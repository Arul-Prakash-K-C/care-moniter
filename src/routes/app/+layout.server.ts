import { redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getActiveMembership } from '$lib/server/care/access';
import { activatePendingInvites } from '$lib/server/care/members';
import { getLang } from '$lib/i18n';

// Shell data only. `circleId`/`role` here are for navigation; every page load and action must
// still call requireCircleAccess itself.
export const load = async (event) => {
	const user = event.locals.user;
	if (!user) redirect(303, `/sign-in?next=${encodeURIComponent(event.url.pathname)}`);
	const db = getDb();
	const membership = await getActiveMembership(db, user.id);
	if (!membership) {
		// An invited family member lands in the circle on whatever /app route they open first.
		// Page loads run alongside this one and saw no membership yet, so reload the same URL.
		const joined = await activatePendingInvites(db, user.id, user, event.locals.requestId);
		if (joined.length) redirect(303, event.url.pathname + event.url.search);
	}
	const onboarding = event.url.pathname === '/app/onboarding';
	if (!membership && !onboarding) redirect(303, '/app/onboarding');
	return {
		user: { id: user.id, phone: user.phone, email: user.email },
		circleId: membership?.circleId ?? null,
		role: membership?.role ?? null,
		lang: getLang(event)
	};
};
