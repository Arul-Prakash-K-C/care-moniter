import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId, runFormAction } from '$lib/server/care/circles';
import {
	consentFormActions,
	getConsentHistory,
	getCurrentConsent,
	withdrawConsent
} from '$lib/server/care/consent';
import { getDb } from '$lib/server/db';

// Every member may see the consent status; only the owner (consent.manage) records or withdraws.
export const load = async (event) => {
	const db = getDb();
	const access = await requireCircleAccess(event, await currentCircleId(db, event), 'record.view');
	return {
		current: await getCurrentConsent(db, access.circleId),
		history: await getConsentHistory(db, access.circleId),
		canManage: access.role === 'owner'
	};
};

export const actions = {
	sendPatientOtp: (event) => runFormAction(() => consentFormActions.sendPatientOtp(event)),
	verifyPatientOtp: (event) => runFormAction(() => consentFormActions.verifyPatientOtp(event)),
	declareGuardian: (event) => runFormAction(() => consentFormActions.declareGuardian(event)),
	withdraw: (event) =>
		runFormAction(async () => {
			const db = getDb();
			const access = await requireCircleAccess(
				event,
				await currentCircleId(db, event),
				'consent.manage'
			);
			const result = await withdrawConsent(db, { ...access, requestId: event.locals.requestId });
			return { step: 'withdrawn' as const, sharesRevoked: result.sharesRevoked };
		})
};
