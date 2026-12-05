import { redirect } from '@sveltejs/kit';
import { safeNext } from '$lib/safe-next';

export const load = ({ locals, url }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.user) redirect(303, next);
	return { next };
};
