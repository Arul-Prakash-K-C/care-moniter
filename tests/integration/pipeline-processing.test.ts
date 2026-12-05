import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careCondition,
	careDocument,
	careEncounter,
	careFact,
	careLabResult,
	careMedication,
	careProcessingJob,
	careProvider
} from '$lib/server/db/schema/care';
import {
	findSeedEntry,
	loadSeedFacts,
	MAX_ATTEMPTS,
	processDocument,
	processPendingJobs,
	requeueDocument,
	runJob,
	seedKey
} from '$lib/server/care/processing';
import {
	getDocumentIntelligenceProvider,
	type DocumentIntelligenceProvider
} from '$lib/server/document-intelligence/provider';
import type { IntegrationResult } from '$lib/server/integrations';
import type { CareExtraction } from '$lib/types/care';
import { createTestDb } from '../helpers/db';
import { createCircle, createDocument, createUser } from '../helpers/factories';

// No AI provider and no network, whatever the local .env says: the demo fallback and a fake
// provider drive the pipeline.
vi.mock('$env/dynamic/private', () => ({ env: { DEMO_MODE: 'true' } }));

const seedFactsPath = path.resolve('tests/fixtures/seed-facts.json');
const seedTitle = 'synthetic-hospital-a-discharge-2025-03';

let db: Database;
let circleId: string;

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
});

async function queuedDocument(title: string, pages = 2) {
	const { document } = await createDocument(db, circleId, { title, pages, status: 'uploaded' });
	const [job] = await db
		.insert(careProcessingJob)
		.values({ circleId, documentId: document.id })
		.returning();
	return { document, job };
}

function fakeProvider(
	results: Array<IntegrationResult<CareExtraction>>
): DocumentIntelligenceProvider {
	const unavailable = { ok: false as const, code: 'provider_unavailable', retryable: false };
	return {
		name: 'fake',
		extractText: async () => unavailable,
		classifyDocument: async () => unavailable,
		extractStructuredData: async () => unavailable,
		extractCareFacts: async () => results.shift() ?? unavailable
	};
}

describe('seed facts', () => {
	it('uses no AI provider in this test run', () => {
		expect(getDocumentIntelligenceProvider().name).toBe('unavailable');
	});

	it('matches a document title to its seed key without the extension, ignoring case', async () => {
		const seed = await loadSeedFacts(seedFactsPath);
		expect(seedKey('Synthetic-Hospital-A-Discharge-2025-03.PDF')).toBe(seedTitle);
		expect(findSeedEntry(seed, 'SYNTHETIC-hospital-a-discharge-2025-03')?.documentType).toBe(
			'discharge_summary'
		);
		expect(findSeedEntry(seed, 'IMG_2041')).toBeNull();
	});

	it('treats a missing seed file as no seed (never fatal)', async () => {
		expect(await loadSeedFacts(path.resolve('tests/fixtures/does-not-exist.json'))).toBeNull();
	});
});

describe('demo fallback processing', () => {
	it('maps pre-extracted facts into records, encounter and review state', async () => {
		const { document } = await queuedDocument(seedTitle);
		expect(await processDocument(db, document.id, { seedFactsPath })).toBe('done');

		const [saved] = await db.select().from(careDocument).where(eq(careDocument.id, document.id));
		expect(saved).toMatchObject({
			documentType: 'discharge_summary',
			documentDate: '2025-03-14',
			status: 'needs_review'
		});
		const facts = await db.select().from(careFact).where(eq(careFact.documentId, document.id));
		// The fact on page 9 of a 2-page document is dropped.
		expect(facts).toHaveLength(5);
		expect(facts.every((fact) => fact.verification === 'auto')).toBe(true);

		const [medication] = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.circleId, circleId));
		expect(medication).toMatchObject({
			genericName: 'clopidogrel',
			displayName: 'Clopilet',
			strength: '75 mg',
			status: 'unconfirmed',
			isBloodThinning: true,
			firstSeenDate: '2025-03-14'
		});
		const [lab] = await db.select().from(careLabResult).where(eq(careLabResult.circleId, circleId));
		expect(lab).toMatchObject({ normalisedTest: 'HbA1c', value: '7.9', sampleDate: '2025-03-09' });
		const [condition] = await db
			.select()
			.from(careCondition)
			.where(eq(careCondition.circleId, circleId));
		expect(condition.text).toBe('Ischaemic stroke');
		const [encounter] = await db
			.select()
			.from(careEncounter)
			.where(eq(careEncounter.circleId, circleId));
		expect(encounter).toMatchObject({
			kind: 'admission',
			startDate: '2025-03-08',
			endDate: '2025-03-14',
			completeness: { diagnosis: true, medication: true, advice: true, follow_up: false }
		});
	});

	it('merges a second document into the same provider and medicine', async () => {
		const { document } = await queuedDocument(`${seedTitle}.pdf`);
		expect(await processDocument(db, document.id, { seedFactsPath })).toBe('done');
		expect(
			await db.select().from(careProvider).where(eq(careProvider.circleId, circleId))
		).toHaveLength(1);
		const medications = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.circleId, circleId));
		expect(medications).toHaveLength(1);
		expect(medications[0].factIds).toHaveLength(2);
		expect(
			await db.select().from(careAllergy).where(eq(careAllergy.circleId, circleId))
		).toHaveLength(0);
	});

	it('fails without retries when there is no provider and no seed entry', async () => {
		const { document, job } = await queuedDocument('IMG_2041');
		expect(await processDocument(db, document.id, { seedFactsPath })).toBe('failed');
		const [saved] = await db
			.select()
			.from(careProcessingJob)
			.where(eq(careProcessingJob.id, job.id));
		expect(saved).toMatchObject({
			status: 'failed',
			errorCode: 'provider_unavailable',
			attempts: MAX_ATTEMPTS
		});
		const [doc] = await db.select().from(careDocument).where(eq(careDocument.id, document.id));
		expect(doc.status).toBe('failed');
		// The cron leaves it alone; "Try again" re-queues it with fresh attempts.
		expect(await runJob(db, job.id, { seedFactsPath })).toBeNull();
		expect(await requeueDocument(db, circleId, document.id)).toEqual({ id: job.id });
		expect(await requeueDocument(db, circleId, 'not-a-uuid')).toBeNull();
	});
});

describe('job retry', () => {
	it('retries a retryable failure on the next cron run, then succeeds', async () => {
		const { document, job } = await queuedDocument('retry-me', 1);
		const extraction: CareExtraction = {
			documentType: 'prescription',
			documentDate: '2026-08-14',
			providerName: 'GP Clinic B (synthetic)',
			providerKind: 'clinic',
			language: 'en',
			facts: [
				{
					kind: 'condition',
					page: 1,
					sourceQuote: 'Type 2 diabetes',
					confidence: 0.95,
					value: { text_as_written: 'Type 2 diabetes' }
				}
			]
		};
		const provider = fakeProvider([{ ok: false, code: 'provider_rate_limited', retryable: true }]);
		expect(await processDocument(db, document.id, { provider })).toBe('failed');
		let [saved] = await db.select().from(careProcessingJob).where(eq(careProcessingJob.id, job.id));
		expect(saved).toMatchObject({
			status: 'failed',
			attempts: 1,
			errorCode: 'provider_rate_limited'
		});

		// The provider recovers: every later call (any job the cron picks up) succeeds.
		provider.extractCareFacts = async () => ({ ok: true, value: extraction });

		const summary = await processPendingJobs(db, { deps: { provider } });
		expect(summary.done).toBeGreaterThanOrEqual(1);
		[saved] = await db.select().from(careProcessingJob).where(eq(careProcessingJob.id, job.id));
		expect(saved).toMatchObject({ status: 'done', attempts: 2, errorCode: null });
		const [doc] = await db.select().from(careDocument).where(eq(careDocument.id, document.id));
		// One confident condition: nothing to review.
		expect(doc.status).toBe('ready');
	});

	it('reclaims a running job whose lease expired, but not a live one', async () => {
		const { job } = await queuedDocument('stalled', 1);
		const past = new Date(Date.now() - 60_000);
		await db
			.update(careProcessingJob)
			.set({ status: 'running', attempts: 1, leaseUntil: new Date(Date.now() + 60_000) })
			.where(eq(careProcessingJob.id, job.id));
		expect(await runJob(db, job.id, { provider: fakeProvider([]) })).toBeNull();
		await db
			.update(careProcessingJob)
			.set({ leaseUntil: past })
			.where(eq(careProcessingJob.id, job.id));
		expect(await runJob(db, job.id, { provider: fakeProvider([]) })).toBe('failed');
	});

	it('stops after the maximum attempts', async () => {
		const { job } = await queuedDocument('exhausted', 1);
		await db
			.update(careProcessingJob)
			.set({ status: 'failed', attempts: MAX_ATTEMPTS })
			.where(and(eq(careProcessingJob.id, job.id)));
		expect(await runJob(db, job.id, {})).toBeNull();
	});
});
