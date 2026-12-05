import { AppError } from '$lib/server/errors';
import { fail, type RequestEvent } from '@sveltejs/kit';
import QRCode from 'qrcode';
import { can } from '$lib/server/care/capabilities';
import { requireOwnCircle } from '$lib/server/care/brief/circle';
import {
	cardFields,
	cardFieldsInput,
	disableCard,
	getCard,
	recentCardViews,
	rotateCard,
	saveCard,
	type CardSnapshot
} from '$lib/server/care/emergency-card';
import { getDb } from '$lib/server/db';
import type { Actions, PageServerLoad } from './$types';

const DEFAULT_FIELDS = [
	'name',
	'age',
	'allergies',
	'bloodThinning',
	'conditions',
	'emergencyContacts'
];

export const load: PageServerLoad = async (event) => {
	const { circleId, role } = await requireOwnCircle(event, 'record.view');
	const db = getDb();
	const card = await getCard(db, circleId);
	return {
		canEdit: can(role, 'emergency_card.edit'),
		allFields: cardFields,
		card: card
			? {
					enabled: card.enabled,
					fields: card.fields,
					snapshot: card.snapshot as CardSnapshot,
					rotatedAt: card.rotatedAt?.toISOString() ?? null
				}
			: null,
		defaultFields: DEFAULT_FIELDS,
		views: can(role, 'access_log.view') ? await recentCardViews(db, circleId) : []
	};
};

/** The one-time QR for a fresh token: the token is only ever in this response, never stored. */
async function issued(event: RequestEvent, token: string) {
	const url = `${event.url.origin}/e/${token}`;
	const qr = await QRCode.toDataURL(url, { margin: 1, width: 480 });
	return { url, token, qr };
}

export const actions: Actions = {
	save: async (event) => {
		const actor = await requireOwnCircle(event, 'emergency_card.edit');
		const form = await event.request.formData();
		const parsed = cardFieldsInput.safeParse(form.getAll('field').map(String));
		if (!parsed.success)
			return fail(400, { action: 'save' as const, error: parsed.error.issues[0].message });
		let token: string | null;
		try {
			({ token } = await saveCard(
				getDb(),
				{ ...actor, requestId: event.locals.requestId },
				parsed.data
			));
		} catch (cause) {
			if (cause instanceof AppError)
				return fail(cause.status, { action: 'save' as const, error: cause.safeMessage });
			throw cause;
		}
		return {
			action: 'save' as const,
			saved: true,
			issued: token ? await issued(event, token) : null
		};
	},

	rotate: async (event) => {
		const actor = await requireOwnCircle(event, 'emergency_card.edit');
		const result = await rotateCard(getDb(), { ...actor, requestId: event.locals.requestId });
		if (!result) return fail(404, { action: 'rotate' as const, error: 'Create the card first.' });
		return { action: 'rotate' as const, issued: await issued(event, result.token) };
	},

	enable: async (event) => {
		const actor = await requireOwnCircle(event, 'emergency_card.edit');
		let result;
		try {
			result = await rotateCard(
				getDb(),
				{ ...actor, requestId: event.locals.requestId },
				{ enable: true }
			);
		} catch (cause) {
			if (cause instanceof AppError)
				return fail(cause.status, { action: 'enable' as const, error: cause.safeMessage });
			throw cause;
		}
		if (!result) return fail(404, { action: 'enable' as const, error: 'Create the card first.' });
		return { action: 'enable' as const, issued: await issued(event, result.token) };
	},

	disable: async (event) => {
		const actor = await requireOwnCircle(event, 'emergency_card.edit');
		const done = await disableCard(getDb(), { ...actor, requestId: event.locals.requestId });
		if (!done) return fail(404, { action: 'disable' as const, error: 'Create the card first.' });
		return { action: 'disable' as const, disabled: true };
	}
};
