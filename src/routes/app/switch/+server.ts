import { redirect } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { CIRCLE_COOKIE, circleCookieOptions, requireCircleAccess } from '$lib/server/care/access';

// The patient switcher (app shell): a plain form POST. Membership is checked before the cookie is
// set (404 for a circle the user is not an active member of), then /app reloads in that circle.
export const POST = async (event) => {
	const form = await event.request.formData();
	const { circleId } = await requireCircleAccess(
		event,
		String(form.get('circleId') ?? ''),
		'record.view'
	);
	event.cookies.set(CIRCLE_COOKIE, circleId, circleCookieOptions(!dev));
	redirect(303, '/app');
};
