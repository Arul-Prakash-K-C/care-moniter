import {
	createHash,
	createHmac,
	randomBytes,
	randomInt,
	scrypt,
	timingSafeEqual,
	type BinaryLike
} from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { and, count, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '$lib/server/db';
import {
	careBrief,
	careConsent,
	careDocumentPage,
	careShare,
	careShareAccess,
	shareScopes
} from '$lib/server/db/schema/care';
import { getServerEnv } from '$lib/server/config/env';
import { recordAuditEvent } from '$lib/server/audit';
import { AppError } from '$lib/server/errors';
import type { EmergencyBrief, FactRef } from '$lib/types/care';
import { buildEmergencyBrief } from './brief/build-brief';
import type { CircleAccess } from './access';
import { sendAlert } from './alerts';
import { hit } from './rate-limit';

// MASTER_PROMPT section 9. Clinician links never touch requireCircleAccess: the token, the PIN
// and the share session cookie are the only way in, and every check is re-run per request.

export const SHARE_EXPIRY_HOURS = { '4h': 4, '24h': 24, '7d': 24 * 7 } as const;
export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MINUTES = 15;
/** Wrong PINs in total (across locks) after which the link is revoked for good. */
export const PIN_TOTAL_FAILURES_REVOKE = 15;
export const SESSION_MINUTES = 30;
export const SHARE_COOKIE = 'ct_share';
/** Per network address, across all shares: stops one client walking many links. */
const PIN_IP_LIMIT = 30;
const PIN_IP_WINDOW_SECONDS = 15 * 60;

export type Share = typeof careShare.$inferSelect;
export type ShareAccessEvent = (typeof careShareAccess.$inferInsert)['event'];
export type RequestMeta = { ipHash: string | null; userAgentClass: string };

export const createShareInput = z.object({
	scope: z.enum(shareScopes, { message: 'Choose what to share.' }),
	expiry: z.enum(['4h', '24h', '7d'], { message: 'Choose how long the link works.' }),
	label: z.string().trim().max(80, 'Keep the label under 80 characters.')
});
export type CreateShareInput = z.infer<typeof createShareInput>;

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const pinPattern = /^\d{4}$/;

export function hashToken(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

function scryptAsync(secret: BinaryLike, salt: BinaryLike, length: number) {
	return new Promise<Buffer>((resolve, reject) =>
		scrypt(secret, salt, length, (error, key) => (error ? reject(error) : resolve(key)))
	);
}

/** `scrypt$<salt>$<hash>`, both base64url. */
export async function hashPin(pin: string) {
	const salt = randomBytes(16);
	const key = await scryptAsync(pin, salt, 32);
	return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPin(pin: string, stored: string) {
	const [scheme, salt, hash] = stored.split('$');
	if (scheme !== 'scrypt' || !salt || !hash) return false;
	const expected = Buffer.from(hash, 'base64url');
	const actual = await scryptAsync(pin, Buffer.from(salt, 'base64url'), expected.length);
	return timingSafeEqual(actual, expected);
}

function randomPin() {
	return String(randomInt(0, 10_000)).padStart(4, '0');
}

/** Page keys (`documentId:pageNo`) the frozen brief cites; the only pages a share may serve. */
export function snapshotPageKeys(brief: EmergencyBrief) {
	const lines = [
		...brief.allergies.lines,
		...brief.bloodThinning,
		...brief.conditions,
		...brief.otherMedicines,
		...brief.recentAdmissions,
		...brief.latestResults,
		...brief.baseline,
		...brief.tonight.lines,
		...brief.gaps
	];
	const keys = new Set<string>();
	for (const line of lines) if (line.source) keys.add(pageKey(line.source));
	return keys;
}

export function pageKey(ref: Pick<FactRef, 'documentId' | 'pageNo'>) {
	return `${ref.documentId}:${ref.pageNo}`;
}

async function hasGrantedConsent(db: Database, circleId: string) {
	const [row] = await db
		.select({ id: careConsent.id })
		.from(careConsent)
		.where(and(eq(careConsent.circleId, circleId), eq(careConsent.status, 'granted')))
		.limit(1);
	return Boolean(row);
}

/**
 * Freezes the brief, creates the share and returns the token and PIN. They are shown once and
 * never stored: only the token's SHA-256 and the PIN's scrypt hash are kept.
 */
export async function createShare(
	db: Database,
	access: CircleAccess,
	input: CreateShareInput,
	requestId?: string,
	now = new Date()
) {
	if (!(await hasGrantedConsent(db, access.circleId)))
		throw new AppError('CONFLICT', 'Record consent before sharing.');
	const token = randomBytes(32).toString('base64url');
	const pin = randomPin();
	const snapshot = await buildEmergencyBrief(db, access.circleId);
	const pinHash = await hashPin(pin);
	const expiresAt = new Date(now.getTime() + SHARE_EXPIRY_HOURS[input.expiry] * 3600_000);
	const share = await db.transaction(async (tx) => {
		const [brief] = await tx
			.insert(careBrief)
			.values({ circleId: access.circleId, snapshot, generatedBy: access.userId, generatedAt: now })
			.returning({ id: careBrief.id });
		const [row] = await tx
			.insert(careShare)
			.values({
				circleId: access.circleId,
				briefId: brief.id,
				tokenHash: hashToken(token),
				scope: input.scope,
				label: input.label || null,
				pinHash,
				expiresAt,
				createdBy: access.userId
			})
			.returning();
		return row;
	});
	await recordAuditEvent(db, {
		action: 'share.created',
		actorId: access.userId,
		circleId: access.circleId,
		resourceType: 'care_share',
		resourceId: share.id,
		requestId,
		metadata: { scope: input.scope, expiry: input.expiry }
	});
	return { share, token, pin };
}

export function shareStatus(
	share: Pick<Share, 'revokedAt' | 'expiresAt' | 'lockedUntil'>,
	now = new Date()
) {
	if (share.revokedAt) return 'revoked' as const;
	if (share.expiresAt <= now) return 'expired' as const;
	if (share.lockedUntil && share.lockedUntil > now) return 'locked' as const;
	return 'active' as const;
}

export async function listShares(db: Database, circleId: string) {
	return db
		.select({
			id: careShare.id,
			label: careShare.label,
			scope: careShare.scope,
			createdAt: careShare.createdAt,
			expiresAt: careShare.expiresAt,
			revokedAt: careShare.revokedAt,
			lockedUntil: careShare.lockedUntil,
			createdBy: careShare.createdBy
		})
		.from(careShare)
		.where(eq(careShare.circleId, circleId))
		.orderBy(desc(careShare.createdAt))
		.limit(50);
}

export async function listShareAccess(db: Database, circleId: string, shareIds: string[]) {
	if (!shareIds.length) return [];
	return db
		.select({
			shareId: careShareAccess.shareId,
			event: careShareAccess.event,
			at: careShareAccess.at
		})
		.from(careShareAccess)
		.where(and(eq(careShareAccess.circleId, circleId), inArray(careShareAccess.shareId, shareIds)))
		.orderBy(desc(careShareAccess.at))
		.limit(500);
}

/** Takes effect at once: every /s request re-reads revoked_at. */
export async function revokeShare(
	db: Database,
	access: CircleAccess,
	shareId: string,
	requestId?: string
) {
	const id = z.string().uuid().safeParse(shareId);
	if (!id.success) throw new AppError('NOT_FOUND', 'That share was not found.');
	const [row] = await db
		.update(careShare)
		.set({ revokedAt: sql`coalesce(${careShare.revokedAt}, now())` })
		.where(and(eq(careShare.id, id.data), eq(careShare.circleId, access.circleId)))
		.returning({ id: careShare.id });
	if (!row) throw new AppError('NOT_FOUND', 'That share was not found.');
	await recordAuditEvent(db, {
		action: 'share.revoked',
		actorId: access.userId,
		circleId: access.circleId,
		resourceType: 'care_share',
		resourceId: row.id,
		requestId
	});
}

/**
 * Looks a token up by its hash. `missing` for an unknown or malformed token; `gone` when the
 * share is revoked, expired, or the circle's consent is no longer granted.
 */
export async function findShareByToken(
	db: Database,
	token: string,
	now = new Date()
): Promise<{ status: 'missing' } | { status: 'gone' } | { status: 'ok'; share: Share }> {
	if (!tokenPattern.test(token)) return { status: 'missing' };
	const hash = hashToken(token);
	const [share] = await db.select().from(careShare).where(eq(careShare.tokenHash, hash)).limit(1);
	if (!share || !timingSafeEqual(Buffer.from(share.tokenHash), Buffer.from(hash)))
		return { status: 'missing' };
	const status = shareStatus(share, now);
	if (status === 'revoked' || status === 'expired') return { status: 'gone' };
	if (!(await hasGrantedConsent(db, share.circleId))) return { status: 'gone' };
	return { status: 'ok', share };
}

export async function loadSnapshot(db: Database, share: Share) {
	const [row] = await db
		.select({ snapshot: careBrief.snapshot })
		.from(careBrief)
		.where(and(eq(careBrief.id, share.briefId), eq(careBrief.circleId, share.circleId)))
		.limit(1);
	return row?.snapshot ?? null;
}

/** `documentId:pageNo` → page id, for the pages this share may serve (none for scope `brief`). */
export async function sharePageIds(db: Database, share: Share, brief: EmergencyBrief) {
	if (share.scope !== 'brief_and_documents') return {};
	const keys = snapshotPageKeys(brief);
	const documentIds = [...new Set([...keys].map((key) => key.split(':')[0]))];
	if (!documentIds.length) return {};
	const pages = await db
		.select({
			id: careDocumentPage.id,
			documentId: careDocumentPage.documentId,
			pageNo: careDocumentPage.pageNo
		})
		.from(careDocumentPage)
		.where(
			and(
				eq(careDocumentPage.circleId, share.circleId),
				inArray(careDocumentPage.documentId, documentIds)
			)
		);
	const map: Record<string, string> = {};
	for (const page of pages) if (keys.has(pageKey(page))) map[pageKey(page)] = page.id;
	return map;
}

/** The page row when this share may serve it: scope allows documents and the snapshot cites it. */
export async function shareablePage(db: Database, share: Share, pageId: string) {
	if (share.scope !== 'brief_and_documents') return null;
	if (!z.string().uuid().safeParse(pageId).success) return null;
	const [page] = await db
		.select()
		.from(careDocumentPage)
		.where(and(eq(careDocumentPage.id, pageId), eq(careDocumentPage.circleId, share.circleId)))
		.limit(1);
	if (!page) return null;
	const brief = await loadSnapshot(db, share);
	if (!brief || !snapshotPageKeys(brief).has(pageKey(page))) return null;
	return page;
}

/** Hashed network address and a coarse device class; nothing that identifies a person directly. */
export function requestMeta(
	event: Pick<RequestEvent, 'getClientAddress' | 'request'>
): RequestMeta {
	let ip: string | null;
	try {
		ip = event.getClientAddress();
	} catch {
		ip = null;
	}
	const secret = getServerEnv().BETTER_AUTH_SECRET ?? '';
	const ipHash = ip ? createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32) : null;
	const agent = event.request.headers.get('user-agent') ?? '';
	const userAgentClass = /mobile|android|iphone|ipad/i.test(agent)
		? 'mobile'
		: agent
			? 'desktop'
			: 'unknown';
	return { ipHash, userAgentClass };
}

export async function logShareAccess(
	db: Database,
	share: Share,
	event: ShareAccessEvent,
	meta: RequestMeta
) {
	await db.insert(careShareAccess).values({
		circleId: share.circleId,
		shareId: share.id,
		event,
		ipHash: meta.ipHash,
		userAgentClass: meta.userAgentClass
	});
}

/** First letter of the patient's name, the time in India, and when the link was made. No health content. */
export async function shareAlertParts(db: Database, share: Share, now = new Date()) {
	const brief = await loadSnapshot(db, share);
	const initial = brief?.header.name.trim().charAt(0).toUpperCase();
	const who = initial ? `${initial}.'s` : "Your family member's";
	const time = new Intl.DateTimeFormat('en-IN', {
		timeZone: 'Asia/Kolkata',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(now);
	// The free-text label can hold names or places, so alerts name the link by when it was made.
	const created = new Intl.DateTimeFormat('en-IN', {
		timeZone: 'Asia/Kolkata',
		day: '2-digit',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(share.createdAt);
	const label = ` (link created ${created})`;
	return { who, time, label };
}

export type PinResult =
	| { ok: true }
	| { ok: false; reason: 'invalid' }
	| { ok: false; reason: 'wrong'; remaining: number }
	| { ok: false; reason: 'locked'; until: Date }
	| { ok: false; reason: 'rate_limited' };

/**
 * Checks a PIN. Five wrong PINs in a row lock the share for 15 minutes (stored on the share, so
 * it holds across instances), log `locked` and alert the owner. A correct PIN logs `opened` and
 * alerts on the first open.
 */
export async function submitPin(
	db: Database,
	share: Share,
	pin: string,
	meta: RequestMeta,
	now = new Date()
): Promise<PinResult> {
	if (share.lockedUntil && share.lockedUntil > now)
		return { ok: false, reason: 'locked', until: share.lockedUntil };
	if (!pinPattern.test(pin)) return { ok: false, reason: 'invalid' };
	const ipKey = meta.ipHash ?? 'unknown';
	const { allowed } = await hit(db, `pin-ip:${ipKey}`, PIN_IP_LIMIT, PIN_IP_WINDOW_SECONDS, now);
	if (!allowed) return { ok: false, reason: 'rate_limited' };

	// Reserve the attempt before checking the PIN, in one UPDATE: a locked, revoked or
	// at-the-limit share is never checked, and parallel guesses cannot pass the limit.
	const [attempt] = await db
		.update(careShare)
		.set({ pinFailedCount: sql`${careShare.pinFailedCount} + 1` })
		.where(
			and(
				eq(careShare.id, share.id),
				isNull(careShare.revokedAt),
				or(isNull(careShare.lockedUntil), lte(careShare.lockedUntil, now)),
				lt(careShare.pinFailedCount, PIN_MAX_FAILURES)
			)
		)
		.returning({ count: careShare.pinFailedCount });
	if (!attempt) return { ok: false, reason: 'locked', until: new Date(now.getTime() + 60_000) };

	if (await verifyPin(pin, share.pinHash)) {
		await db.update(careShare).set({ pinFailedCount: 0 }).where(eq(careShare.id, share.id));
		const [previous] = await db
			.select({ id: careShareAccess.id })
			.from(careShareAccess)
			.where(and(eq(careShareAccess.shareId, share.id), eq(careShareAccess.event, 'opened')))
			.limit(1);
		await logShareAccess(db, share, 'opened', meta);
		if (!previous) {
			const { who, time, label } = await shareAlertParts(db, share, now);
			await sendAlert(
				db,
				share.circleId,
				'share_opened',
				`${who} CareThread brief was opened at ${time}${label}.`
			);
		}
		return { ok: true };
	}

	await logShareAccess(db, share, 'pin_failed', meta);
	// The access log keeps every wrong PIN, so it is the cumulative count that never resets.
	const [total] = await db
		.select({ n: count() })
		.from(careShareAccess)
		.where(and(eq(careShareAccess.shareId, share.id), eq(careShareAccess.event, 'pin_failed')));
	if (total.n >= PIN_TOTAL_FAILURES_REVOKE) {
		const [revoked] = await db
			.update(careShare)
			.set({ revokedAt: now, pinFailedCount: 0 })
			.where(and(eq(careShare.id, share.id), isNull(careShare.revokedAt)))
			.returning({ id: careShare.id });
		if (revoked) {
			await recordAuditEvent(db, {
				action: 'share.revoked',
				circleId: share.circleId,
				resourceType: 'care_share',
				resourceId: share.id,
				metadata: { reason: 'pin_failures' }
			});
			const { who, time, label } = await shareAlertParts(db, share, now);
			await sendAlert(
				db,
				share.circleId,
				'share_locked',
				`${who} CareThread link was turned off after ${PIN_TOTAL_FAILURES_REVOKE} wrong PINs at ${time}${label}.`,
				`share-revoked:${share.id}`
			);
		}
		return { ok: false, reason: 'locked', until: now };
	}
	if (attempt.count < PIN_MAX_FAILURES)
		return { ok: false, reason: 'wrong', remaining: PIN_MAX_FAILURES - attempt.count };

	const until = new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000);
	await db
		.update(careShare)
		.set({ pinFailedCount: 0, lockedUntil: until })
		.where(and(eq(careShare.id, share.id), gte(careShare.pinFailedCount, PIN_MAX_FAILURES)));
	await logShareAccess(db, share, 'locked', meta);
	const { who, time, label } = await shareAlertParts(db, share, now);
	await sendAlert(
		db,
		share.circleId,
		'share_locked',
		`${who} CareThread link was locked after ${PIN_MAX_FAILURES} wrong PINs at ${time}${label}.`,
		`share-locked:${share.id}`
	);
	return { ok: false, reason: 'locked', until };
}

function sessionSignature(share: Share, expiresAtMs: number) {
	// The PIN hash is per-share and secret, so a cookie can never be replayed against another share.
	const key = `${getServerEnv().BETTER_AUTH_SECRET ?? ''}:${share.pinHash}`;
	return createHmac('sha256', key).update(`${share.id}.${expiresAtMs}`).digest('base64url');
}

/** Cookie value `<shareId>.<expiresAtMs>.<hmac>`; the expiry is checked server side too. */
export function createSessionValue(share: Share, now = new Date()) {
	const expiresAtMs = now.getTime() + SESSION_MINUTES * 60_000;
	return `${share.id}.${expiresAtMs}.${sessionSignature(share, expiresAtMs)}`;
}

export function hasValidSession(share: Share, value: string | undefined, now = new Date()) {
	if (!value) return false;
	const [shareId, expiresAt, signature] = value.split('.');
	if (shareId !== share.id || !signature) return false;
	const expiresAtMs = Number(expiresAt);
	if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now.getTime()) return false;
	const expected = Buffer.from(sessionSignature(share, expiresAtMs));
	const actual = Buffer.from(signature);
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sessionCookieOptions(token: string, secure: boolean) {
	return {
		path: `/s/${token}`,
		httpOnly: true,
		secure,
		sameSite: 'strict' as const,
		maxAge: SESSION_MINUTES * 60
	};
}
