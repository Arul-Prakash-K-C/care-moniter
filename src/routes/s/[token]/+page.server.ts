import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { getDb } from '$lib/server/db';
import {
	SHARE_COOKIE,
	createSessionValue,
	findShareByToken,
	hasValidSession,
	loadSnapshot,
	logShareAccess,
	requestMeta,
	sessionCookieOptions,
	sharePageIds,
	submitPin
} from '$lib/server/care/shares';
import { addNoteBack, noteBackInput } from '$lib/server/care/note-back';
import { AppError } from '$lib/server/errors';

// Token access only (no account): never requireCircleAccess. Every load and action re-reads the
// share, so revoke, expiry and consent withdrawal take effect on the next request.

async function validShare(event: RequestEvent) {
	const result = await findShareByToken(getDb(), event.params.token ?? '');
	if (result.status === 'missing') error(404, 'Link not found');
	if (result.status === 'gone') error(410, 'This link has expired');
	return result.share;
}

async function sessionShare(event: RequestEvent) {
	const share = await validShare(event);
	if (!hasValidSession(share, event.cookies.get(SHARE_COOKIE))) return null;
	return share;
}

export const load = async (event: RequestEvent) => {
	const lang = event.url.searchParams.get('lang') === 'ta' ? ('ta' as const) : ('en' as const);
	const share = await validShare(event);
	if (!hasValidSession(share, event.cookies.get(SHARE_COOKIE))) {
		const locked = share.lockedUntil && share.lockedUntil > new Date();
		return {
			lang,
			unlocked: false as const,
			lockedUntil: locked ? share.lockedUntil!.toISOString() : null
		};
	}
	const db = getDb();
	const brief = await loadSnapshot(db, share);
	if (!brief) error(410, 'This link has expired');
	return {
		lang,
		unlocked: true as const,
		token: event.params.token!,
		brief,
		pageIds: await sharePageIds(db, share, brief)
	};
};

export const actions = {
	pin: async (event: RequestEvent) => {
		const share = await validShare(event);
		const form = await event.request.formData();
		const result = await submitPin(
			getDb(),
			share,
			String(form.get('pin') ?? ''),
			requestMeta(event)
		);
		if (result.ok) {
			event.cookies.set(
				SHARE_COOKIE,
				createSessionValue(share),
				sessionCookieOptions(event.params.token!, !dev)
			);
			return { unlocked: true };
		}
		if (result.reason === 'wrong')
			return fail(400, { pinError: 'wrong' as const, remaining: result.remaining });
		if (result.reason === 'locked')
			return fail(423, { pinError: 'locked' as const, lockedUntil: result.until.toISOString() });
		if (result.reason === 'rate_limited') return fail(429, { pinError: 'rate_limited' as const });
		return fail(400, { pinError: 'invalid' as const });
	},
	review: async (event: RequestEvent) => {
		const share = await sessionShare(event);
		if (!share) return fail(401, { sessionEnded: true });
		await logShareAccess(getDb(), share, 'reviewed', requestMeta(event));
		return { reviewed: true };
	},
	note: async (event: RequestEvent) => {
		const share = await sessionShare(event);
		if (!share) return fail(401, { sessionEnded: true });
		const form = await event.request.formData();
		const parsed = noteBackInput.safeParse({
			text: form.get('text') ?? '',
			authorLabel: form.get('authorLabel') ?? ''
		});
		if (!parsed.success)
			return fail(400, { noteError: parsed.error.issues[0]?.message ?? 'Check the note.' });
		const file = form.get('file');
		try {
			await addNoteBack(
				getDb(),
				share,
				parsed.data,
				file instanceof File ? file : null,
				requestMeta(event)
			);
			return { noteSent: true };
		} catch (value) {
			if (value instanceof AppError) return fail(value.status, { noteError: value.safeMessage });
			throw value;
		}
	}
};
