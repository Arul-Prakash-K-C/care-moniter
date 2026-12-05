import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { and, desc, eq, like } from 'drizzle-orm';
import QRCode from 'qrcode';
import { getDb } from '$lib/server/db';
import { careAlert } from '$lib/server/db/schema/care';
import { getActiveMembership, requireCircleAccess } from '$lib/server/care/access';
import { can, type Capability, type CapabilityContext } from '$lib/server/care/capabilities';
import {
	createShare,
	createShareInput,
	listShareAccess,
	listShares,
	revokeShare,
	shareStatus
} from '$lib/server/care/shares';
import { AppError } from '$lib/server/errors';
import { getLang } from '$lib/i18n';

/** The caller's circle, checked for `capability` (URL ids are never used here). */
async function access(event: RequestEvent, capability: Capability, ctx?: CapabilityContext) {
	const userId = event.locals.user?.id;
	if (!userId) error(401, 'Please sign in to continue.');
	const membership = await getActiveMembership(getDb(), userId, event.locals.selectedCircle);
	if (!membership) error(404, 'Not found');
	return requireCircleAccess(event, membership.circleId, capability, ctx);
}

function actionError(value: unknown) {
	if (value instanceof AppError) return fail(value.status, { error: value.safeMessage });
	throw value;
}

export const load = async (event: RequestEvent) => {
	const { circleId, role } = await access(event, 'record.view');
	const db = getDb();
	const canSeeLog = can(role, 'access_log.view');
	const rows = await listShares(db, circleId);
	const events = canSeeLog
		? await listShareAccess(
				db,
				circleId,
				rows.map((row) => row.id)
			)
		: [];
	const alerts = canSeeLog
		? await db
				.select({
					id: careAlert.id,
					message: careAlert.message,
					status: careAlert.status,
					createdAt: careAlert.createdAt
				})
				.from(careAlert)
				.where(and(eq(careAlert.circleId, circleId), like(careAlert.kind, 'share_%')))
				.orderBy(desc(careAlert.createdAt))
				.limit(20)
		: [];
	const now = new Date();
	return {
		lang: getLang(event),
		canRevoke: can(role, 'share.revoke'),
		canShareDocuments: can(role, 'share.create', { shareScope: 'brief_and_documents' }),
		canSeeLog,
		shares: rows.map((row) => ({
			id: row.id,
			label: row.label,
			scope: row.scope,
			createdAt: row.createdAt.toISOString(),
			expiresAt: row.expiresAt.toISOString(),
			status: shareStatus(row, now),
			events: events
				.filter((item) => item.shareId === row.id)
				.map((item) => ({ event: item.event, at: item.at.toISOString() }))
		})),
		alerts: alerts.map((alert) => ({
			id: alert.id,
			message: alert.message,
			unread: alert.status === 'unread',
			createdAt: alert.createdAt.toISOString()
		}))
	};
};

export const actions = {
	create: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const parsed = createShareInput.safeParse({
			scope: form.get('scope'),
			expiry: form.get('expiry'),
			label: form.get('label') ?? ''
		});
		if (!parsed.success) {
			await access(event, 'record.view');
			return fail(400, { error: parsed.error.issues[0]?.message ?? 'Check the form.' });
		}
		const circle = await access(event, 'share.create', { shareScope: parsed.data.scope });
		try {
			const { share, token, pin } = await createShare(
				getDb(),
				circle,
				parsed.data,
				event.locals.requestId
			);
			const url = `${event.url.origin}/s/${token}`;
			const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M' });
			return {
				created: {
					id: share.id,
					url,
					pin,
					qr,
					label: share.label,
					expiresAt: share.expiresAt.toISOString()
				}
			};
		} catch (value) {
			return actionError(value);
		}
	},
	revoke: async (event: RequestEvent) => {
		const circle = await access(event, 'share.revoke');
		const form = await event.request.formData();
		try {
			await revokeShare(getDb(), circle, String(form.get('shareId') ?? ''), event.locals.requestId);
			return { revoked: true };
		} catch (value) {
			return actionError(value);
		}
	},
	markAlertsRead: async (event: RequestEvent) => {
		const { circleId } = await access(event, 'access_log.view');
		await getDb()
			.update(careAlert)
			.set({ status: 'read' })
			.where(
				and(
					eq(careAlert.circleId, circleId),
					eq(careAlert.status, 'unread'),
					like(careAlert.kind, 'share_%')
				)
			);
		return { markedRead: true };
	}
};
