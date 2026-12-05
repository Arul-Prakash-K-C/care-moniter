import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { careStorageKey, LocalDiskObjectStorageProvider } from '$lib/server/integrations/storage';

let root: string;
let storage: LocalDiskObjectStorageProvider;

beforeAll(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'carethread-storage-'));
	storage = new LocalDiskObjectStorageProvider(root);
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('local disk storage', () => {
	const ref = { bucket: 'local', key: careStorageKey('c1', 'd1', 1, 'PNG') };

	it('builds keys without file names', () => {
		expect(ref.key).toBe('circles/c1/documents/d1/page-1.png');
	});

	it('round-trips bytes and metadata, then retires the object', async () => {
		const body = new Uint8Array([1, 2, 3]);
		expect(await storage.upload(ref, body, { contentType: 'image/png', byteSize: 3 })).toEqual({
			ok: true,
			value: undefined
		});
		expect(await storage.exists(ref)).toEqual({ ok: true, value: true });
		const downloaded = await storage.download(ref);
		expect(downloaded.ok && [...downloaded.value.body]).toEqual([1, 2, 3]);
		expect(downloaded.ok && downloaded.value.metadata.contentType).toBe('image/png');
		await storage.retire(ref);
		expect(await storage.exists(ref)).toEqual({ ok: true, value: false });
		expect(await storage.download(ref)).toMatchObject({ ok: false, code: 'not_found' });
	});

	it('has no signed URLs (callers stream through the server)', async () => {
		expect(await storage.createAuthorizedDownload()).toMatchObject({
			ok: false,
			code: 'signed_url_unsupported'
		});
	});

	it('refuses keys that escape the storage root', async () => {
		expect(
			await storage.upload({ bucket: 'local', key: '../outside.png' }, new Uint8Array([1]), {
				contentType: 'image/png',
				byteSize: 1
			})
		).toMatchObject({ ok: false });
	});
});
