import { rm } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, getTableName, sql } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careAuditEvent, careSchema, careVoiceNote } from '$lib/server/db/schema/care';
import { getObjectStorageProvider } from '$lib/server/integrations/storage';
import { crc32 } from '$lib/server/care/export';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import {
	addMember,
	createCircle,
	createDocument,
	createFact,
	createUser
} from '../helpers/factories';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');

// Storage under a temp folder instead of .data/storage.
const temp = await vi.hoisted(async () => {
	const { mkdtemp } = await import('node:fs/promises');
	const { tmpdir } = await import('node:os');
	const path = await import('node:path');
	return { root: await mkdtemp(path.join(tmpdir(), 'carethread-circle-')) };
});
vi.mock('$lib/server/integrations/storage', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/server/integrations/storage')>();
	const provider = new original.LocalDiskObjectStorageProvider(temp.root);
	return { ...original, getObjectStorageProvider: () => provider, storageBucket: () => 'local' };
});
const storage = getObjectStorageProvider();

type Settings = typeof import('../../src/routes/app/settings/+page.server');
type Export = typeof import('../../src/routes/app/settings/export/+server');
let settings: Settings;
let exportRoute: Export;
let db: Database;

const stale = () => new Date(Date.now() - 11 * 60 * 1000);

async function outcome(promise: Promise<unknown>) {
	try {
		return {
			returned: (await promise) as { status?: number; data?: Record<string, unknown> } | undefined
		};
	} catch (err) {
		const { status, location } = err as { status?: number; location?: string };
		if (status === undefined) throw err;
		return { returned: undefined, status, location };
	}
}

/** Names in a store-only ZIP, read from its central directory, with each entry's bytes. */
function zipEntries(zip: Uint8Array) {
	const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
	const end = zip.length - 22;
	let at = view.getUint32(end + 16, true);
	const entries = new Map<string, Uint8Array>();
	for (let i = 0; i < view.getUint16(end + 10, true); i++) {
		const size = view.getUint32(at + 20, true);
		const nameLength = view.getUint16(at + 28, true);
		const offset = view.getUint32(at + 42, true);
		const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
		const start = offset + 30 + view.getUint16(offset + 26, true);
		const data = zip.subarray(start, start + size);
		expect(crc32(data)).toBe(view.getUint32(at + 16, true));
		entries.set(name, data);
		at += 46 + nameLength;
	}
	return entries;
}

async function circleWithFiles() {
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const { circle } = await createCircle(db, owner.id);
	await addMember(db, circle.id, contributor.id);
	const { document, pages } = await createDocument(db, circle.id, { pages: 2 });
	for (const page of pages)
		await storage.upload(
			{ bucket: 'local', key: page.storageKey },
			new Uint8Array([page.pageNo, 7]),
			{
				contentType: 'image/png',
				byteSize: 2
			}
		);
	await createFact(db, circle.id, document.id, { kind: 'medication' });
	const voiceKey = `circles/${circle.id}/voice/note-1.webm`;
	await storage.upload({ bucket: 'local', key: voiceKey }, new Uint8Array([9]), {
		contentType: 'audio/webm',
		byteSize: 1
	});
	await db.insert(careVoiceNote).values({
		circleId: circle.id,
		storageKey: voiceKey,
		transcript: 'synthetic',
		recordedBy: owner.id
	});
	return { owner, contributor, circleId: circle.id, pages, voiceKey };
}

beforeAll(async () => {
	db = await createTestDb();
	settings = await import('../../src/routes/app/settings/+page.server');
	exportRoute = await import('../../src/routes/app/settings/export/+server');
});
afterAll(() => rm(temp.root, { recursive: true, force: true }));

describe('settings: language', () => {
	it('saves the language cookie for any member and refuses anything else', async () => {
		const { contributor } = await circleWithFiles();
		const event = fakeEvent({ user: { id: contributor.id }, formData: { lang: 'ta' } });
		expect((await outcome(settings.actions.language(event as never))).returned).toEqual({
			languageSaved: true
		});
		expect(event.cookies.get('lang')).toBe('ta');
		const bad = fakeEvent({ user: { id: contributor.id }, formData: { lang: 'fr' } });
		expect((await outcome(settings.actions.language(bad as never))).returned?.status).toBe(400);
		expect(
			(await outcome(settings.actions.language(fakeEvent({ formData: { lang: 'ta' } }) as never)))
				.status
		).toBe(401);
	});

	it('load tells the page who may export and delete', async () => {
		const { owner, contributor } = await circleWithFiles();
		expect(
			(await settings.load(fakeEvent({ user: { id: owner.id } }) as never)).canManageData
		).toBe(true);
		expect(
			(await settings.load(fakeEvent({ user: { id: contributor.id } }) as never)).canManageData
		).toBe(false);
		const stranger = await createUser(db);
		expect(
			(await outcome(settings.load(fakeEvent({ user: { id: stranger.id } }) as never))).status
		).toBe(404);
	});
});

describe('settings: export', () => {
	const post = (user?: { id: string }, sessionCreatedAt?: Date) =>
		outcome(exportRoute.POST(fakeEvent({ user, sessionCreatedAt, method: 'POST' }) as never));

	it('returns a ZIP of originals, the brief PDF and facts JSON', async () => {
		const { owner, circleId } = await circleWithFiles();
		const response = (await post({ id: owner.id })).returned as unknown as Response;
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('application/zip');
		expect(response.headers.get('content-disposition')).toMatch(
			/^attachment; filename="carethread-export-\d{4}-\d{2}-\d{2}\.zip"$/
		);
		const entries = zipEntries(new Uint8Array(await response.arrayBuffer()));
		const originals = [...entries.keys()].filter((name) => name.startsWith('originals/'));
		expect(originals).toEqual([
			'originals/001-2025-03-14-discharge_summary/page-1.png',
			'originals/001-2025-03-14-discharge_summary/page-2.png'
		]);
		expect([...entries.get(originals[1])!]).toEqual([2, 7]);
		expect(new TextDecoder().decode(entries.get('brief.pdf')!.subarray(0, 5))).toBe('%PDF-');
		const facts = JSON.parse(new TextDecoder().decode(entries.get('facts.json')!));
		expect(facts.circle.id).toBe(circleId);
		expect(facts.facts).toHaveLength(1);
		expect(facts.documents[0].pages).toHaveLength(2);
		expect(facts.consent).toHaveLength(1);
		expect(facts.missingPages).toEqual([]);
		const audit = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.circleId, circleId));
		expect(audit.map((row) => row.eventType)).toContain('circle.exported');
	});

	it('lists pages missing from storage instead of failing', async () => {
		const { owner, pages } = await circleWithFiles();
		await storage.retire({ bucket: 'local', key: pages[0].storageKey });
		const response = (await post({ id: owner.id })).returned as unknown as Response;
		const entries = zipEntries(new Uint8Array(await response.arrayBuffer()));
		const facts = JSON.parse(new TextDecoder().decode(entries.get('facts.json')!));
		expect(facts.missingPages).toEqual([{ documentId: pages[0].documentId, pageNo: 1 }]);
	});

	it('requires a recent OTP verification', async () => {
		const { owner } = await circleWithFiles();
		const response = (await post({ id: owner.id }, stale())).returned as unknown as Response;
		expect(response.status).toBe(403);
		expect(await response.json()).toMatchObject({ reverify: true });
	});

	it('is owner only: contributor 403, non-member 404, signed out 401', async () => {
		const { contributor } = await circleWithFiles();
		expect((await post({ id: contributor.id })).status).toBe(403);
		expect((await post({ id: (await createUser(db)).id })).status).toBe(404);
		expect((await post()).status).toBe(401);
	});
});

describe('settings: delete circle', () => {
	const del = (user?: { id: string }, confirm = 'DELETE', sessionCreatedAt?: Date) =>
		outcome(
			settings.actions.delete(fakeEvent({ user, sessionCreatedAt, formData: { confirm } }) as never)
		);

	async function circleRowCounts(circleId: string) {
		const counts: Record<string, number> = {};
		for (const table of Object.values(careSchema)) {
			const name = getTableName(table);
			if (name === 'care_rate_limit' || name === 'care_audit_event') continue;
			const column = name === 'care_circle' ? 'id' : 'circle_id';
			const result = (await db.execute(
				sql`select count(*)::int as n from ${sql.identifier(name)} where ${sql.identifier(column)} = ${circleId}`
			)) as unknown as { rows: { n: number }[] };
			counts[name] = Number(result.rows[0].n);
		}
		return counts;
	}

	it('needs the typed confirmation and a recent OTP; nothing is deleted otherwise', async () => {
		const { owner, circleId } = await circleWithFiles();
		const wrong = await del({ id: owner.id }, 'delete');
		expect(wrong.returned?.status).toBe(400);
		const stalePlease = await del({ id: owner.id }, 'DELETE', stale());
		expect(stalePlease.returned?.status).toBe(403);
		expect(stalePlease.returned?.data).toMatchObject({ reverify: true });
		expect((await circleRowCounts(circleId)).care_circle).toBe(1);
	});

	it('is owner only: contributor 403, non-member 404, signed out 401', async () => {
		const { contributor, circleId } = await circleWithFiles();
		expect((await del({ id: contributor.id })).status).toBe(403);
		expect((await del({ id: (await createUser(db)).id })).status).toBe(404);
		expect((await del()).status).toBe(401);
		expect((await circleRowCounts(circleId)).care_circle).toBe(1);
	});

	it('removes every row and stored object, keeping only content-free audit rows', async () => {
		const { owner, contributor, circleId, pages, voiceKey } = await circleWithFiles();
		const before = await circleRowCounts(circleId);
		expect(before.care_document_page).toBe(2);
		expect(before.care_circle_member).toBe(2);

		const result = await del({ id: owner.id });
		expect(result).toMatchObject({ status: 303, location: '/app/onboarding' });

		const after = await circleRowCounts(circleId);
		expect(Object.values(after).every((n) => n === 0)).toBe(true);
		for (const page of pages)
			expect(await storage.exists({ bucket: 'local', key: page.storageKey })).toEqual({
				ok: true,
				value: false
			});
		expect(await storage.exists({ bucket: 'local', key: voiceKey })).toEqual({
			ok: true,
			value: false
		});

		const audit = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.resourceId, circleId));
		const deleted = audit.find((row) => row.eventType === 'circle.deleted');
		expect(deleted).toMatchObject({ circleId: null, actorUserId: owner.id });
		expect(deleted?.metadata).toEqual({ objects: 3 });
		// The contributor and owner now have no circle and land on onboarding.
		const { getActiveMembership } = await import('$lib/server/care/access');
		expect(await getActiveMembership(db, contributor.id)).toBeNull();
		expect(await getActiveMembership(db, owner.id)).toBeNull();
	});
});
