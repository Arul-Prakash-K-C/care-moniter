import { createHash } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { getLang } from '$lib/i18n';
import { openCard } from '$lib/server/care/emergency-card';
import { hit } from '$lib/server/care/rate-limit';
import { getDb } from '$lib/server/db';
import type { PageServerLoad } from './$types';

// The only circle-data route without requireCircleAccess: the emergency card is opened by its
// token, with no PIN by design (MASTER_PROMPT section 10). Disabled, rotated and unknown tokens
// all get the same 404.
export const load: PageServerLoad = async (event) => {
	const db = getDb();
	const ipKey = createHash('sha256').update(event.getClientAddress()).digest('hex').slice(0, 32);
	const { allowed } = await hit(db, `e:${ipKey}`, 30, 60);
	if (!allowed) throw error(429, 'Too many requests. Wait a minute and try again.');

	const card = await openCard(db, event.params.token, {
		userAgent: event.request.headers.get('user-agent'),
		requestId: event.locals.requestId
	});
	if (!card) throw error(404, 'This card is not available.');
	return { card, lang: getLang(event) };
};
