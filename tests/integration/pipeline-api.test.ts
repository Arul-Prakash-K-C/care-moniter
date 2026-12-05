import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from '$lib/server/db';
import { careProcessingJob } from '$lib/server/db/schema/care';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';
import { GET as fileGet } from '../../src/routes/api/files/[pageId]/+server';
import { GET as cronGet, POST as cronPost } from '../../src/routes/api/jobs/process/+server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createDocument, createUser } from '../helpers/factories';

vi.mock('$env/dynamic/private', () => ({
	env: { DEMO_MODE: 'false', CRON_SECRET: 'test-cron-secret-0123456789' }
}));

let db: Database;
let pageId: string;
let missingPageId: string;
let storageKey: string;
const users = { owner: '', contributor: '', outsider: '' };
const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

async function status(promise: unknown) {
	try {
		const response = (await promise) as Response;
		return response.status;
	} catch (thrown) {
		return (thrown as { status?: number }).status ?? 500;
	}
}

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const outsider = await createUser(db);
	const circleId = (await createCircle(db, owner.id)).circle.id;
	await createCircle(db, outsider.id);
	await addMember(db, circleId, contributor.id, 'contributor');
	Object.assign(users, { owner: owner.id, contributor: contributor.id, outsider: outsider.id });
	const { pages } = await createDocument(db, circleId, { pages: 2 });
	pageId = pages[0].id;
	missingPageId = pages[1].id;
	storageKey = pages[0].storageKey;
	await getObjectStorageProvider().upload({ bucket: storageBucket(), key: storageKey }, bytes, {
		contentType: 'image/png',
		byteSize: bytes.byteLength
	});
});

afterAll(() => getObjectStorageProvider().retire({ bucket: storageBucket(), key: storageKey }));

describe('GET /api/files/[pageId]', () => {
	const get = (userId: string | undefined, id = pageId) =>
		fileGet(
			fakeEvent({ user: userId ? { id: userId } : undefined, params: { pageId: id } }) as never
		);

	it('streams the page to the owner and a contributor, never cached', async () => {
		for (const userId of [users.owner, users.contributor]) {
			const response = (await get(userId)) as Response;
			expect(response.status).toBe(200);
			expect(response.headers.get('content-type')).toBe('image/png');
			expect(response.headers.get('cache-control')).toBe('private, no-store');
			expect(response.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
			expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...bytes]);
		}
	});

	it('is 404 for another circle’s member, 401 signed out, 404 for bad or missing pages', async () => {
		expect(await status(get(users.outsider))).toBe(404);
		expect(await status(get(undefined))).toBe(401);
		expect(await status(get(undefined, 'not-a-uuid'))).toBe(401);
		expect(await status(get(users.owner, 'not-a-uuid'))).toBe(404);
		expect(await status(get(users.owner, crypto.randomUUID()))).toBe(404);
		// The row exists but its object does not.
		expect(await status(get(users.owner, missingPageId))).toBe(404);
	});
});

describe('/api/jobs/process', () => {
	const call = (handler: typeof cronGet, authorization?: string) =>
		handler(
			fakeEvent({
				method: handler === cronPost ? 'POST' : 'GET',
				headers: authorization ? { authorization } : {}
			}) as never
		);

	it('refuses a missing or wrong secret', async () => {
		expect(await status(call(cronGet))).toBe(401);
		expect(await status(call(cronGet, 'Bearer wrong'))).toBe(401);
		expect(await status(call(cronPost, 'test-cron-secret-0123456789'))).toBe(401);
	});

	it('runs pending jobs with the right secret (GET from Vercel Cron, or POST)', async () => {
		const response = (await call(cronGet, 'Bearer test-cron-secret-0123456789')) as Response;
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ processed: 0, done: 0, failed: 0 });

		// A queued job is picked up (and fails cleanly: no AI provider, no demo facts).
		const { document } = await createDocument(db, (await db.query.careCircle.findFirst())!.id, {
			status: 'uploaded'
		});
		await db
			.insert(careProcessingJob)
			.values({ circleId: document.circleId, documentId: document.id });
		const post = (await call(cronPost, 'Bearer test-cron-secret-0123456789')) as Response;
		expect(await post.json()).toEqual({ processed: 1, done: 0, failed: 1 });
	});
});
