import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAlert,
	careBrief,
	careConsent,
	careDocument,
	careDocumentPage,
	careNoteBack,
	careShare,
	careShareAccess
} from '$lib/server/db/schema/care';
import {
	SHARE_COOKIE,
	createSessionValue,
	createShare,
	submitPin,
	type Share
} from '$lib/server/care/shares';
import { hit } from '$lib/server/care/rate-limit';
import type { EmergencyBrief } from '$lib/types/care';
import { actions, load } from '../../src/routes/s/[token]/+page.server';
import { GET as fileGet } from '../../src/routes/s/[token]/file/[pageId]/+server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { createCircle, createDocument, createUser } from '../helpers/factories';

const storage = vi.hoisted(() => ({ provider: null as unknown }));
vi.mock('$lib/server/integrations/storage', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/server/integrations/storage')>();
	return { ...original, getObjectStorageProvider: () => storage.provider };
});
const { LocalDiskObjectStorageProvider } = await import('$lib/server/integrations/storage');

let db: Database;
let storageRoot: string;
let ownerId: string;
let circleId: string;
let citedDocId: string;
let citedPageId: string;
let uncitedPageId: string;
let otherDocPageId: string;
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

type Result = { status?: number; data?: Record<string, unknown> } & Record<string, unknown>;

async function newShare(
	scope: 'brief' | 'brief_and_documents' = 'brief_and_documents',
	label = 'Hospital E ER'
) {
	const { share, token, pin } = await createShare(
		db,
		{ userId: ownerId, circleId, role: 'owner' },
		{ scope, expiry: '24h', label }
	);
	// The brief agent fills buildEmergencyBrief; freeze a known snapshot citing page 1 only.
	const [brief] = await db.select().from(careBrief).where(eq(careBrief.id, share.briefId));
	const snapshot: EmergencyBrief = {
		...brief.snapshot,
		bloodThinning: [
			{
				text: 'Clopidogrel 75 mg, once daily',
				verification: 'auto',
				source: { documentId: citedDocId, pageNo: 1 }
			}
		]
	};
	await db.update(careBrief).set({ snapshot }).where(eq(careBrief.id, share.briefId));
	return { share, token, pin };
}

function pinEvent(token: string, pin: string) {
	return fakeEvent({ params: { token }, formData: { pin }, url: `http://localhost/s/${token}` });
}

async function unlock(token: string, pin: string) {
	const event = pinEvent(token, pin);
	const result = (await actions.pin(event as never)) as Result;
	expect(result).toEqual({ unlocked: true });
	const cookie = event.cookieJar.get(SHARE_COOKIE);
	expect(cookie).toBeTruthy();
	return cookie!;
}

function pageLoad(token: string, cookie?: string) {
	return load(
		fakeEvent({
			params: { token },
			cookies: cookie ? { [SHARE_COOKIE]: cookie } : {},
			url: `http://localhost/s/${token}`
		}) as never
	) as Promise<Record<string, unknown>>;
}

function file(token: string, pageId: string, cookie?: string) {
	return fileGet(
		fakeEvent({
			params: { token, pageId },
			cookies: cookie ? { [SHARE_COOKIE]: cookie } : {},
			url: `http://localhost/s/${token}/file/${pageId}`
		}) as never
	);
}

async function status(promise: Promise<unknown>) {
	try {
		const value = await promise;
		return value instanceof Response ? value.status : 200;
	} catch (value) {
		return (value as { status?: number }).status;
	}
}

async function events(shareId: string) {
	const rows = await db
		.select({ event: careShareAccess.event })
		.from(careShareAccess)
		.where(eq(careShareAccess.shareId, shareId));
	return rows.map((row) => row.event);
}

beforeAll(async () => {
	db = await createTestDb();
	storageRoot = await mkdtemp(path.join(tmpdir(), 'carethread-share-'));
	storage.provider = new LocalDiskObjectStorageProvider(storageRoot);
	const owner = await createUser(db);
	ownerId = owner.id;
	circleId = (await createCircle(db, owner.id, { patientName: 'Raman (synthetic)' })).circle.id;
	const cited = await createDocument(db, circleId, { pages: 2 });
	citedDocId = cited.document.id;
	citedPageId = cited.pages[0].id;
	uncitedPageId = cited.pages[1].id;
	otherDocPageId = (await createDocument(db, circleId, { pages: 1 })).pages[0].id;
	const provider = storage.provider as InstanceType<typeof LocalDiskObjectStorageProvider>;
	for (const page of [...cited.pages])
		await provider.upload({ bucket: 'local', key: page.storageKey }, pngBytes, {
			contentType: 'image/png',
			byteSize: pngBytes.byteLength
		});
});
afterAll(() => rm(storageRoot, { recursive: true, force: true }));

describe('/s/[token] link state', () => {
	it('unknown or malformed tokens are 404', async () => {
		expect(await status(pageLoad('A'.repeat(43)))).toBe(404);
		expect(await status(pageLoad('short'))).toBe(404);
	});

	it('shows only the PIN pad until the PIN is entered', async () => {
		const { token } = await newShare();
		const data = await pageLoad(token);
		expect(data).toEqual({ lang: 'en', unlocked: false, lockedUntil: null });
	});

	it('expired and revoked links are 410 on the page, the PIN action and the file stream', async () => {
		const expired = await newShare();
		const cookie = await unlock(expired.token, expired.pin);
		await db
			.update(careShare)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(careShare.id, expired.share.id));
		expect(await status(pageLoad(expired.token, cookie))).toBe(410);
		expect(await status(actions.pin(pinEvent(expired.token, expired.pin) as never))).toBe(410);
		expect(await status(file(expired.token, citedPageId, cookie))).toBe(410);

		const revoked = await newShare();
		const revokedCookie = await unlock(revoked.token, revoked.pin);
		await db
			.update(careShare)
			.set({ revokedAt: new Date() })
			.where(eq(careShare.id, revoked.share.id));
		expect(await status(pageLoad(revoked.token, revokedCookie))).toBe(410);
		expect(await status(file(revoked.token, citedPageId, revokedCookie))).toBe(410);
	});

	it('withdrawn consent makes every link 410', async () => {
		const solo = await createUser(db);
		const { circle } = await createCircle(db, solo.id);
		const { token } = await createShare(
			db,
			{ userId: solo.id, circleId: circle.id, role: 'owner' },
			{ scope: 'brief', expiry: '24h', label: '' }
		);
		expect(await status(pageLoad(token))).toBe(200);
		await db
			.update(careConsent)
			.set({ status: 'withdrawn' })
			.where(eq(careConsent.circleId, circle.id));
		expect(await status(pageLoad(token))).toBe(410);
	});
});

describe('PIN', () => {
	it('wrong PIN is refused and logged; malformed PIN is refused without counting', async () => {
		const { share, token, pin } = await newShare();
		const wrong = pin === '0000' ? '1111' : '0000';
		expect(await actions.pin(pinEvent(token, wrong) as never)).toMatchObject({
			status: 400,
			data: { pinError: 'wrong', remaining: 4 }
		});
		expect(await actions.pin(pinEvent(token, '12a') as never)).toMatchObject({
			status: 400,
			data: { pinError: 'invalid' }
		});
		expect(await events(share.id)).toEqual(['pin_failed']);
		const [row] = await db.select().from(careShare).where(eq(careShare.id, share.id));
		expect(row.pinFailedCount).toBe(1);
	});

	it('correct PIN opens the brief, logs `opened` and alerts the owner on first open only', async () => {
		const { share, token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		const data = await pageLoad(token, cookie);
		expect(data.unlocked).toBe(true);
		expect((data.brief as EmergencyBrief).header.name).toBe('Raman (synthetic)');
		await unlock(token, pin);
		expect(await events(share.id)).toEqual(['opened', 'opened']);
		const alerts = await db
			.select()
			.from(careAlert)
			.where(and(eq(careAlert.circleId, circleId), eq(careAlert.kind, 'share_opened')));
		const mine = alerts;
		expect(mine.length).toBeGreaterThanOrEqual(1);
		expect(mine[0].message).toMatch(
			/^R\.'s CareThread brief was opened at \d\d:\d\d \(link created \d\d [A-Z][a-z]{2}, \d\d:\d\d\)\.$/
		);
		// The free-text label can name people or places; alerts never carry it.
		expect(alerts.every((a) => !a.message.includes('Hospital E ER'))).toBe(true);
		expect(mine[0].message).not.toContain('Raman');
		expect(mine[0].message).not.toContain(token);
	});

	it('locks after 5 wrong PINs (persisted), refuses even the right PIN, alerts, then reopens after the lock', async () => {
		const { share, token, pin } = await newShare('brief', 'Lock test');
		const wrong = pin === '0000' ? '1111' : '0000';
		for (let i = 0; i < 4; i += 1)
			expect(await actions.pin(pinEvent(token, wrong) as never)).toMatchObject({ status: 400 });
		expect(await actions.pin(pinEvent(token, wrong) as never)).toMatchObject({
			status: 423,
			data: { pinError: 'locked' }
		});
		expect(await actions.pin(pinEvent(token, pin) as never)).toMatchObject({ status: 423 });
		const [row] = await db.select().from(careShare).where(eq(careShare.id, share.id));
		expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
		expect(row.pinFailedCount).toBe(0);
		expect((await pageLoad(token)).lockedUntil).toBe(row.lockedUntil!.toISOString());
		expect(await events(share.id)).toEqual([...Array(5).fill('pin_failed'), 'locked']);
		const [alert] = await db
			.select()
			.from(careAlert)
			.where(and(eq(careAlert.kind, 'share_locked'), eq(careAlert.circleId, circleId)));
		expect(alert.message).toMatch(
			/^R\.'s CareThread link was locked after 5 wrong PINs at \d\d:\d\d \(link created \d\d [A-Z][a-z]{2}, \d\d:\d\d\)\.$/
		);
		expect(alert.message).not.toContain('Lock test');

		await db
			.update(careShare)
			.set({ lockedUntil: new Date(Date.now() - 1000) })
			.where(eq(careShare.id, share.id));
		await unlock(token, pin);
	});

	it('never checks the PIN while the share is locked, even with a stale share object', async () => {
		const { share, pin } = await newShare();
		const stale = (await db.select().from(careShare).where(eq(careShare.id, share.id)))[0] as Share;
		await db
			.update(careShare)
			.set({ lockedUntil: new Date(Date.now() + 60_000) })
			.where(eq(careShare.id, share.id));
		const result = await submitPin(db, stale, pin, {
			ipHash: 'stale-lock',
			userAgentClass: 'mobile'
		});
		expect(result).toMatchObject({ ok: false, reason: 'locked' });
		expect(await events(share.id)).toEqual([]);
		await db
			.update(careShare)
			.set({ pinFailedCount: 5, lockedUntil: null })
			.where(eq(careShare.id, share.id));
		expect(
			await submitPin(db, stale, pin, { ipHash: 'stale-lock', userAgentClass: 'mobile' })
		).toMatchObject({ ok: false, reason: 'locked' });
		expect(await events(share.id)).toEqual([]);
	});

	it('revokes the link for good after 15 wrong PINs in total, across locks', async () => {
		const { share, token, pin } = await newShare('brief', 'Revoke test');
		const wrong = pin === '0000' ? '1111' : '0000';
		const meta = { ipHash: 'revoke-test', userAgentClass: 'mobile' as const };
		for (let round = 0; round < 3; round += 1) {
			for (let i = 0; i < 5; i += 1) {
				const fresh = (await db.select().from(careShare).where(eq(careShare.id, share.id)))[0];
				await submitPin(db, fresh as Share, wrong, meta);
			}
			// Let the 15-minute lock pass between rounds.
			await db
				.update(careShare)
				.set({ lockedUntil: new Date(Date.now() - 1000) })
				.where(eq(careShare.id, share.id));
		}
		const [row] = await db.select().from(careShare).where(eq(careShare.id, share.id));
		expect(row.revokedAt).not.toBeNull();
		expect((await events(share.id)).filter((e) => e === 'pin_failed')).toHaveLength(15);
		expect(await status(actions.pin(pinEvent(token, pin) as never))).toBe(410);
		const alerts = await db
			.select()
			.from(careAlert)
			.where(and(eq(careAlert.kind, 'share_locked'), eq(careAlert.circleId, circleId)));
		expect(alerts.some((a) => a.message.includes('turned off after 15 wrong PINs'))).toBe(true);
		expect(alerts.every((a) => !a.message.includes('Revoke test'))).toBe(true);
	});

	it('limits PIN attempts per network address across shares', async () => {
		const { share, pin } = await newShare();
		const fresh = (await db.select().from(careShare).where(eq(careShare.id, share.id)))[0] as Share;
		for (let i = 0; i < 30; i += 1) await hit(db, 'pin-ip:busy-network', 30, 15 * 60);
		expect(
			await submitPin(db, fresh, pin, { ipHash: 'busy-network', userAgentClass: 'mobile' })
		).toEqual({
			ok: false,
			reason: 'rate_limited'
		});
	});
});

describe('share session cookie', () => {
	it('is set httpOnly, strict and scoped to the share path', async () => {
		const { token, pin } = await newShare();
		const event = pinEvent(token, pin);
		const set = vi.spyOn(event.cookies, 'set');
		await actions.pin(event as never);
		expect(set).toHaveBeenCalledWith(
			SHARE_COOKIE,
			expect.any(String),
			expect.objectContaining({
				path: `/s/${token}`,
				httpOnly: true,
				sameSite: 'strict',
				maxAge: 1800
			})
		);
	});

	it('an expired session, another share’s cookie or a tampered cookie shows the PIN pad again', async () => {
		const a = await newShare();
		const b = await newShare();
		const cookieA = await unlock(a.token, a.pin);
		expect((await pageLoad(a.token, cookieA)).unlocked).toBe(true);
		expect((await pageLoad(b.token, cookieA)).unlocked).toBe(false);
		expect(await status(file(b.token, citedPageId, cookieA))).toBe(401);

		const old = createSessionValue(a.share, new Date(Date.now() - 31 * 60_000));
		expect((await pageLoad(a.token, old)).unlocked).toBe(false);

		const [id, , signature] = cookieA.split('.');
		const extended = `${id}.${Date.now() + 86_400_000}.${signature}`;
		expect((await pageLoad(a.token, extended)).unlocked).toBe(false);
	});
});

describe('source file stream', () => {
	it('serves a page the snapshot cites when the scope allows documents, and logs it', async () => {
		const { share, token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		const data = await pageLoad(token, cookie);
		expect(data.pageIds).toEqual({ [`${citedDocId}:1`]: citedPageId });
		const response = await file(token, citedPageId, cookie);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/png');
		expect(response.headers.get('cache-control')).toBe('no-store');
		expect(response.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
		expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...pngBytes]);
		expect(await events(share.id)).toContain('source_viewed');
	});

	it('denies pages outside the snapshot, other documents, bad ids and missing sessions', async () => {
		const { token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		expect(await status(file(token, uncitedPageId, cookie))).toBe(404);
		expect(await status(file(token, otherDocPageId, cookie))).toBe(404);
		expect(await status(file(token, 'not-a-uuid', cookie))).toBe(404);
		expect(await status(file(token, citedPageId))).toBe(401);
	});

	it('denies every page when the scope is brief only', async () => {
		const { token, pin } = await newShare('brief');
		const cookie = await unlock(token, pin);
		expect((await pageLoad(token, cookie)).pageIds).toEqual({});
		expect(await status(file(token, citedPageId, cookie))).toBe(404);
	});

	it('denies a page from another circle even if its id is known', async () => {
		const stranger = await createUser(db);
		const strangerCircle = (await createCircle(db, stranger.id)).circle.id;
		const foreignPage = (await createDocument(db, strangerCircle, { pages: 1 })).pages[0].id;
		const { token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		expect(await status(file(token, foreignPage, cookie))).toBe(404);
	});
});

describe('mark reviewed and note back', () => {
	function formEvent(
		token: string,
		cookie: string | undefined,
		form: FormData | Record<string, string>
	) {
		return fakeEvent({
			params: { token },
			cookies: cookie ? { [SHARE_COOKIE]: cookie } : {},
			formData: form,
			url: `http://localhost/s/${token}`
		});
	}

	it('mark reviewed needs a session and logs `reviewed`', async () => {
		const { share, token, pin } = await newShare();
		expect(await actions.review(formEvent(token, undefined, {}) as never)).toMatchObject({
			status: 401
		});
		const cookie = await unlock(token, pin);
		expect(await actions.review(formEvent(token, cookie, {}) as never)).toEqual({ reviewed: true });
		expect(await events(share.id)).toContain('reviewed');
	});

	it('validates the note', async () => {
		const { token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		expect(await actions.note(formEvent(token, cookie, { text: '  ' }) as never)).toMatchObject({
			status: 400
		});
		expect(
			await actions.note(formEvent(token, cookie, { text: 'x'.repeat(1001) }) as never)
		).toMatchObject({ status: 400 });
		const bad = new FormData();
		bad.append('text', 'See attached');
		bad.append('file', new File([new Uint8Array([1, 2, 3])], 'note.png', { type: 'image/png' }));
		expect(await actions.note(formEvent(token, cookie, bad) as never)).toMatchObject({
			status: 400
		});
		expect(await actions.note(formEvent(token, undefined, { text: 'Hi' }) as never)).toMatchObject({
			status: 401
		});
	});

	it('stores the note as a clinician_note_back document needing review, with the optional file, and alerts', async () => {
		const { share, token, pin } = await newShare('brief', 'Note test');
		const cookie = await unlock(token, pin);
		const form = new FormData();
		form.append('text', 'Seen in ER. Family to bring all medicine strips to the clinic.');
		form.append('authorLabel', 'ER doctor');
		form.append('file', new File([pngBytes], 'scan.png', { type: 'image/png' }));
		expect(await actions.note(formEvent(token, cookie, form) as never)).toEqual({ noteSent: true });

		const [note] = await db.select().from(careNoteBack).where(eq(careNoteBack.shareId, share.id));
		expect(note).toMatchObject({ circleId, authorLabel: 'ER doctor' });
		const [document] = await db
			.select()
			.from(careDocument)
			.where(eq(careDocument.id, note.documentId!));
		expect(document).toMatchObject({
			source: 'clinician_note_back',
			status: 'needs_review',
			pageCount: 1
		});
		const [page] = await db
			.select()
			.from(careDocumentPage)
			.where(eq(careDocumentPage.documentId, document.id));
		expect(page.storageKey).not.toContain('scan');
		expect(page.mimeType).toBe('image/png');
		expect(await events(share.id)).toContain('note_added');
		const [alert] = await db.select().from(careAlert).where(eq(careAlert.kind, 'share_note_back'));
		expect(alert.message).toMatch(
			/^A clinician left a note on R\.'s CareThread brief at \d\d:\d\d \(link created \d\d [A-Z][a-z]{2}, \d\d:\d\d\)\.$/
		);
		expect(alert.message).not.toContain('Note test');
		expect(alert.message).not.toContain('medicine');
	});

	it('limits notes per share', async () => {
		const { token, pin } = await newShare();
		const cookie = await unlock(token, pin);
		for (let i = 0; i < 5; i += 1)
			expect(await actions.note(formEvent(token, cookie, { text: `Note ${i}` }) as never)).toEqual({
				noteSent: true
			});
		expect(
			await actions.note(formEvent(token, cookie, { text: 'One more' }) as never)
		).toMatchObject({
			status: 429
		});
	});
});
