import { error, redirect } from '@sveltejs/kit';
import { getActiveMembership, requireCircleAccess } from '$lib/server/care/access';
import {
	createCircleWithPatient,
	formValues,
	onboardingSchema,
	runFormAction
} from '$lib/server/care/circles';
import { consentFormActions, getCurrentConsent } from '$lib/server/care/consent';
import { activatePendingInvites, memberFormActions } from '$lib/server/care/members';
import { getDb } from '$lib/server/db';

// Steps: 1–2 create the circle and patient (no circle yet), 3 consent, 4 optional invite.
export const load = async (event) => {
	const user = event.locals.user;
	if (!user) throw error(401, 'Please sign in to continue.');
	const db = getDb();
	const membership = await getActiveMembership(db, user.id);
	if (!membership) {
		// An invited family member's first sign-in: join the circle that invited this phone or email.
		const joined = await activatePendingInvites(db, user.id, user, event.locals.requestId);
		if (joined.length) redirect(303, '/app');
		return { step: 'circle' as const };
	}
	const access = await requireCircleAccess(event, membership.circleId, 'record.view');
	if (access.role !== 'owner') redirect(303, '/app');
	const consent = await getCurrentConsent(db, access.circleId);
	return { step: consent ? ('invite' as const) : ('consent' as const) };
};

export const actions = {
	create: (event) =>
		runFormAction(async () => {
			const user = event.locals.user;
			if (!user) throw error(401, 'Please sign in to continue.');
			const input = onboardingSchema.parse(await formValues(event.request));
			await createCircleWithPatient(getDb(), user.id, input, event.locals.requestId);
			redirect(303, '/app/onboarding');
		}),
	sendPatientOtp: (event) => runFormAction(() => consentFormActions.sendPatientOtp(event)),
	verifyPatientOtp: (event) =>
		runFormAction(async () => {
			await consentFormActions.verifyPatientOtp(event);
			redirect(303, '/app/onboarding');
		}),
	declareGuardian: (event) =>
		runFormAction(async () => {
			await consentFormActions.declareGuardian(event);
			redirect(303, '/app/onboarding');
		}),
	invite: (event) => runFormAction(() => memberFormActions.invite(event))
};
