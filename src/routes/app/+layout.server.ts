import { redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getActiveMembership } from '$lib/server/care/access';
import { getLang } from '$lib/i18n';

// Shell data only. `circleId`/`role` here are for navigation; every page load and action must
// still call requireCircleAccess itself.
export const load = async (event) => {
	const user = event.locals.user;
	if (!user) redirect(303, `/sign-in?next=${encodeURIComponent(event.url.pathname)}`);
	const membership = await getActiveMembership(getDb(), user.id);
	const onboarding = event.url.pathname === '/app/onboarding';
	if (!membership && !onboarding) redirect(303, '/app/onboarding');
	return {
		user: { id: user.id, phone: user.phone },
		circleId: membership?.circleId ?? null,
		role: membership?.role ?? null,
		lang: getLang(event)
	};
};
