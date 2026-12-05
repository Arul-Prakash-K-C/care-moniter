import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import type { Database } from '$lib/server/db';
import {
	careAuditEvent,
	careDocument,
	careDocumentPage,
	careFact,
	careProcessingJob
} from '$lib/server/db/schema/care';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';
import { importSimulatedAbdm, loadSimulatedAbdmBundle } from '$lib/server/care/documents';
import {
	actions as uploadActions,
	load as uploadLoad
} from '../../src/routes/app/upload/+page.server';
import { load as listLoad } from '../../src/routes/app/documents/+page.server';
import {
	actions as detailActions,
	load as detailLoad
} from '../../src/routes/app/documents/[id]/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createDocument, createUser } from '../helpers/factories';

// No AI provider (whatever the local .env says), no demo facts: uploads store and then fail to read.
vi.mock('$env/dynamic/private', () => ({ env: { DEMO_MODE: 'false', PROCESS_INLINE: 'true' } }));

const png = (seed: number) =>
	new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, seed, seed + 1, seed + 2, 7]);

async function pdfBytes(pages: number) {
	const pdf = await PDFDocument.create();
	for (let index = 0; index < pages; index++) pdf.addPage([200, 200]);
	return new Uint8Array(await pdf.save());
}

function form(files: File[], fields: Record<string, string> = {}) {
	const data = new FormData();
	for (const file of files) data.append('pages', file);
	for (const [key, value] of Object.entries(fields)) data.append(key, value);
	return data;
}

async function outcome(promise: Promise<unknown>) {
	try {
		return { value: await promise, status: 200 };
	} catch (thrown) {
		const value = thrown as { status?: number; location?: string };
		return { value, status: value.status ?? 500, location: value.location };
	}
}

let db: Database;
let circleId: string;
let otherCircleId: string;
const users = { owner: '', contributor: '', outsider: '' };
const storedKeys: string[] = [];

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const outsider = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
	otherCircleId = (await createCircle(db, outsider.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	Object.assign(users, { owner: owner.id, contributor: contributor.id, outsider: outsider.id });
});

afterAll(async () => {
	const pages = await db.select({ key: careDocumentPage.storageKey }).from(careDocumentPage);
	const storage = getObjectStorageProvider();
	for (const key of new Set([...storedKeys, ...pages.map((page) => page.key)]))
		await storage.retire({ bucket: storageBucket(), key });
});

describe('upload action', () => {
	it('stores photos as one multi-page document, queues and runs its job', async () => {
		const result = await outcome(
			uploadActions.upload(
				fakeEvent({
					user: { id: users.owner },
					formData: form(
						[
							new File([png(1)], 'synthetic-gp-clinic-b-rx.jpg.png', { type: 'image/png' }),
							new File([png(2)], 'page-2.png', { type: 'image/png' })
						],
						{ source: 'camera_scan' }
					)
				}) as never
			)
		);
		expect(result.status).toBe(303);
		const documentId = result.location!.match(/documents\/([0-9a-f-]{36})/)![1];
		const [document] = await db.select().from(careDocument).where(eq(careDocument.id, documentId));
		expect(document).toMatchObject({
			circleId,
			title: 'synthetic-gp-clinic-b-rx.jpg',
			source: 'camera_scan',
			pageCount: 2,
			uploadedBy: users.owner,
			// No AI provider and not in demo mode: the pages are kept and the document can be retried.
			status: 'failed'
		});
		const pages = await db
			.select()
			.from(careDocumentPage)
			.where(eq(careDocumentPage.documentId, documentId));
		expect(pages.map((page) => page.pageNo).sort()).toEqual([1, 2]);
		expect(pages.every((page) => !page.storageKey.includes('synthetic'))).toBe(true);
		const stored = await getObjectStorageProvider().download({
			bucket: storageBucket(),
			key: pages[0].storageKey
		});
		expect(stored.ok).toBe(true);
		const [job] = await db
			.select()
			.from(careProcessingJob)
			.where(eq(careProcessingJob.documentId, documentId));
		expect(job).toMatchObject({ status: 'failed', errorCode: 'provider_unavailable' });
		const audits = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.resourceId, documentId));
		expect(audits[0]).toMatchObject({ eventType: 'document.uploaded' });
		expect(JSON.stringify(audits[0].metadata)).not.toContain('synthetic');
	});

	it('turns one PDF into a page row per PDF page and flags a duplicate upload', async () => {
		const bytes = await pdfBytes(3);
		const upload = () =>
			outcome(
				uploadActions.upload(
					fakeEvent({
						user: { id: users.contributor },
						formData: form([new File([bytes], 'report.pdf', { type: 'application/pdf' })], {
							title: 'Lab report March'
						})
					}) as never
				)
			);
		const first = await upload();
		expect(first.status).toBe(303);
		expect(first.location).not.toContain('duplicate');
		const documentId = first.location!.match(/documents\/([0-9a-f-]{36})/)![1];
		const pages = await db
			.select()
			.from(careDocumentPage)
			.where(eq(careDocumentPage.documentId, documentId));
		expect(pages).toHaveLength(3);
		expect(new Set(pages.map((page) => page.storageKey)).size).toBe(1);
		const [document] = await db.select().from(careDocument).where(eq(careDocument.id, documentId));
		expect(document).toMatchObject({ title: 'Lab report March', pageCount: 3 });
		const second = await upload();
		expect(second.location).toContain('duplicate=1');
	});

	it('refuses invalid uploads with a message', async () => {
		const cases: Array<[File[], string]> = [
			[[], 'Choose at least one'],
			[[new File(['hello'], 'notes.txt', { type: 'text/plain' })], 'PDF, JPEG, PNG, or WebP'],
			[[new File([png(3)], 'photo.pdf', { type: 'image/png' })], 'matching extension'],
			[[new File(['not a png'], 'photo.png', { type: 'image/png' })], 'could not be verified'],
			[
				[
					new File([await pdfBytes(1)], 'a.pdf', { type: 'application/pdf' }),
					new File([png(4)], 'b.png', { type: 'image/png' })
				],
				'one PDF at a time'
			]
		];
		for (const [files, message] of cases) {
			const result = await outcome(
				uploadActions.upload(
					fakeEvent({ user: { id: users.owner }, formData: form(files) }) as never
				)
			);
			const failure = result.value as { status: number; data: { message: string } };
			expect(failure.status).toBe(400);
			expect(failure.data.message).toContain(message);
		}
	});

	it('allows owner and contributor, 404 for a non-member, 401 when signed out', async () => {
		expect(
			(await outcome(uploadLoad(fakeEvent({ user: { id: users.owner } }) as never))).status
		).toBe(200);
		const contributor = await outcome(
			uploadLoad(fakeEvent({ user: { id: users.contributor } }) as never)
		);
		expect(contributor.status).toBe(200);
		expect(contributor.value).toMatchObject({ demoFallback: false });
		const stranger = await createUser(db);
		expect(
			(await outcome(uploadLoad(fakeEvent({ user: { id: stranger.id } }) as never))).status
		).toBe(404);
		expect((await outcome(uploadLoad(fakeEvent() as never))).status).toBe(401);
		const signedOut = await outcome(
			uploadActions.upload(
				fakeEvent({ formData: form([new File([png(5)], 'x.png', { type: 'image/png' })]) }) as never
			)
		);
		expect(signedOut.status).toBe(401);
	});
});

describe('documents list and detail', () => {
	it('lists the circle’s documents with filters, never another circle’s', async () => {
		await createDocument(db, circleId, {
			title: 'Old prescription',
			documentType: 'prescription',
			documentDate: '2025-04-01'
		});
		await createDocument(db, otherCircleId, { title: 'Someone else' });
		const all = (await listLoad(
			fakeEvent({ user: { id: users.contributor }, url: 'http://localhost/app/documents' }) as never
		)) as { documents: Array<{ title: string }> };
		expect(all.documents.map((d) => d.title)).toContain('Old prescription');
		expect(all.documents.map((d) => d.title)).not.toContain('Someone else');
		const filtered = (await listLoad(
			fakeEvent({
				user: { id: users.owner },
				url: 'http://localhost/app/documents?type=prescription&from=2025-01-01&to=2025-12-31&provider=bad'
			}) as never
		)) as { documents: Array<{ title: string }>; filters: Record<string, unknown> };
		expect(filtered.documents.map((d) => d.title)).toEqual(['Old prescription']);
		expect(filtered.filters.provider).toBeUndefined();
		expect(
			(
				await outcome(
					listLoad(
						fakeEvent({
							user: { id: users.outsider },
							url: 'http://localhost/app/documents'
						}) as never
					)
				)
			).status
		).toBe(200);
		expect(
			(await outcome(listLoad(fakeEvent({ url: 'http://localhost/app/documents' }) as never)))
				.status
		).toBe(401);
	});

	it('shows a document with pages and facts; another circle’s document is 404', async () => {
		const { document } = await createDocument(db, circleId, { pages: 2 });
		const data = (await detailLoad(
			fakeEvent({
				user: { id: users.contributor },
				params: { id: document.id },
				url: `http://localhost/app/documents/${document.id}?uploaded=1`
			}) as never
		)) as { pages: unknown[]; uploaded: boolean; preExtracted: boolean };
		expect(data.pages).toHaveLength(2);
		expect(data.uploaded).toBe(true);
		expect(data.preExtracted).toBe(false);
		const outsider = await outcome(
			detailLoad(fakeEvent({ user: { id: users.outsider }, params: { id: document.id } }) as never)
		);
		expect(outsider.status).toBe(404);
		expect(
			(
				await outcome(
					detailLoad(fakeEvent({ user: { id: users.owner }, params: { id: 'nope' } }) as never)
				)
			).status
		).toBe(404);
		expect(
			(await outcome(detailLoad(fakeEvent({ params: { id: document.id } }) as never))).status
		).toBe(401);
	});

	it('retries a failed document; refuses one that is not failed', async () => {
		const [failed] = await db
			.select({ id: careDocument.id })
			.from(careDocument)
			.where(eq(careDocument.status, 'failed'))
			.limit(1);
		const retried = await outcome(
			detailActions.retry(
				fakeEvent({
					user: { id: users.contributor },
					params: { id: failed.id },
					formData: {}
				}) as never
			)
		);
		expect(retried.value).toEqual({ retried: true });
		const { document } = await createDocument(db, circleId);
		const refused = await outcome(
			detailActions.retry(
				fakeEvent({ user: { id: users.owner }, params: { id: document.id }, formData: {} }) as never
			)
		);
		expect((refused.value as { status: number }).status).toBe(409);
		const outsider = await outcome(
			detailActions.retry(
				fakeEvent({
					user: { id: users.outsider },
					params: { id: failed.id },
					formData: {}
				}) as never
			)
		);
		// Another circle's document id is a plain 404 (MASTER_PROMPT section 5), not a 409.
		expect(outsider.status).toBe(404);
	});
});

describe('simulated ABDM import', () => {
	it('reports a missing bundle cleanly', async () => {
		const result = await outcome(
			uploadActions.abdm(fakeEvent({ user: { id: users.owner }, formData: {} }) as never)
		);
		// Phase 3 may install scripts/simulated-abdm-bundle.json; either outcome is clean.
		expect([200, 404]).toContain((result.value as { status?: number }).status ?? 200);
	});

	it('imports a bundle once as simulated documents with facts and a stored PDF', async () => {
		const bundle = await loadSimulatedAbdmBundle(
			path.resolve('tests/fixtures/simulated-abdm-bundle.json')
		);
		expect(bundle).not.toBeNull();
		const access = { userId: users.owner, circleId, role: 'owner' as const };
		expect(await importSimulatedAbdm(db, access, bundle!)).toEqual({ imported: 1, skipped: 0 });
		expect(await importSimulatedAbdm(db, access, bundle!)).toEqual({ imported: 0, skipped: 1 });
		const [document] = await db
			.select()
			.from(careDocument)
			// The test above may already have imported scripts/simulated-abdm-bundle.json.
			.where(
				and(
					eq(careDocument.source, 'simulated_abdm'),
					eq(careDocument.title, bundle!.documents[0].title)
				)
			);
		expect(document).toMatchObject({
			circleId,
			documentType: 'lab_report',
			status: 'ready',
			pageCount: 1
		});
		const facts = await db.select().from(careFact).where(eq(careFact.documentId, document.id));
		expect(facts).toHaveLength(1);
		const [page] = await db
			.select()
			.from(careDocumentPage)
			.where(eq(careDocumentPage.documentId, document.id));
		const stored = await getObjectStorageProvider().download({
			bucket: storageBucket(),
			key: page.storageKey
		});
		expect(stored.ok && new TextDecoder().decode(stored.value.body.slice(0, 5))).toBe('%PDF-');
	});
});
