import { redirect } from '@sveltejs/kit';
import { getLang } from '$lib/i18n';
import { safeNext } from '$lib/safe-next';

export const load = (event) => {
	const next = safeNext(event.url.searchParams.get('next'));
	if (event.locals.user) redirect(303, next);
	return { next, lang: getLang(event) };
};
