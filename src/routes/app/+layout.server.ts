import { redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getActiveMembership, listMemberships } from '$lib/server/care/access';
import { activatePendingInvites } from '$lib/server/care/members';
import { getLang } from '$lib/i18n';

// Shell data only. `circleId`/`role`/`circles` here are for navigation; every page load and
// action must still call requireCircleAccess itself.
export const load = async (event) => {
	const user = event.locals.user;
	if (!user) redirect(303, `/sign-in?next=${encodeURIComponent(event.url.pathname)}`);
	const db = getDb();
	const membership = await getActiveMembership(db, user.id, event.locals.selectedCircle);
	// An invite can arrive while the user already belongs to another circle (a second patient), so
	// pending invites are checked on every shell load, not only for users without a circle.
	const joined = await activatePendingInvites(db, user.id, user, event.locals.requestId);
	// Page loads run alongside this one and saw no membership yet, so reload the same URL.
	if (joined.length && !membership) redirect(303, event.url.pathname + event.url.search);
	const onboarding = event.url.pathname === '/app/onboarding';
	if (!membership && !onboarding) redirect(303, '/app/onboarding');
	const circles = membership ? await listMemberships(db, user.id) : [];
	return {
		user: { id: user.id, phone: user.phone, email: user.email },
		circleId: membership?.circleId ?? null,
		role: membership?.role ?? null,
		circles: circles.map((row) => ({
			id: row.circleId,
			role: row.role,
			patientName: row.patientName ?? ''
		})),
		lang: getLang(event)
	};
};
