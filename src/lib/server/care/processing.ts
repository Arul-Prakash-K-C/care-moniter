import { readFile } from 'node:fs/promises';
import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careDocument,
	careDocumentPage,
	careProcessingJob,
	careProvider
} from '$lib/server/db/schema/care';
import { isDemoMode } from '$lib/server/config/env';
import {
	getDocumentIntelligenceProvider,
	type DocumentIntelligenceInput,
	type DocumentIntelligenceProvider
} from '$lib/server/document-intelligence/provider';
import { extractComparisonDocumentText } from '$lib/server/document-intelligence/document-text-extractor';
import { normalizeFilename } from '$lib/server/files/validation';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';
import { safeLog } from '$lib/server/logging';
import { seedFacts, type CareExtraction, type SeedFacts } from '$lib/types/care';
import { mapExtraction } from './extraction-mapper';
import { sameProvider } from './normalise';
import bundledSeedFacts from '../../../../scripts/seed-facts.json';

// MASTER_PROMPT section 7 steps 2–10 and BUILD_PLAN section 4 (jobs): uploads run inline right
// after upload; GET /api/jobs/process (Vercel Cron) retries queued, failed and stalled jobs.

export const MAX_ATTEMPTS = 3;
const LEASE_MS = 5 * 60_000;

export type ProcessingDeps = {
	provider?: DocumentIntelligenceProvider;
	/** A JSON file to read instead of the bundled scripts/seed-facts.json (tests). */
	seedFactsPath?: string;
};

class ProcessingError extends Error {
	constructor(
		readonly code: string,
		readonly retryable: boolean
	) {
		super(code);
	}
}

const seedCache = new Map<string, SeedFacts>();

/**
 * Pre-extracted demo facts, or null when the file is missing or invalid (never fatal). Without a
 * path it is scripts/seed-facts.json, imported as a JSON module so the server build (Vercel demo
 * deployment) carries it; a path reads that file from disk instead (tests).
 */
export async function loadSeedFacts(file?: string): Promise<SeedFacts | null> {
	const cacheKey = file ?? 'bundled';
	const cached = seedCache.get(cacheKey);
	if (cached) return cached;
	let raw: unknown = bundledSeedFacts;
	if (file) {
		try {
			raw = JSON.parse(await readFile(file, 'utf8'));
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT')
				safeLog('warn', 'Seed facts file could not be read', { errorName: (error as Error)?.name });
			return null;
		}
	}
	const parsed = seedFacts.safeParse(raw);
	if (!parsed.success) {
		safeLog('warn', 'Seed facts file is not valid', { errorName: 'ZodError' });
		return null;
	}
	seedCache.set(cacheKey, parsed.data);
	return parsed.data;
}

/**
 * Seed matching rule: a document matches the seed entry whose key, lowercased and without a
 * .pdf/.jpg/.jpeg/.png/.webp extension, equals the document title treated the same way. Upload
 * titles default to the first file's name without its extension.
 */
export function seedKey(name: string) {
	return normalizeFilename(name)
		.toLowerCase()
		.replace(/\.(pdf|jpe?g|png|webp)$/, '')
		.trim();
}

export function findSeedEntry(seed: SeedFacts | null, title: string): CareExtraction | null {
	if (!seed) return null;
	const wanted = seedKey(title);
	for (const [key, entry] of Object.entries(seed)) if (seedKey(key) === wanted) return entry;
	return null;
}

/** True when this document would take pre-extracted demo facts (for the "pre-extracted (demo)" label). */
export async function usesDemoFacts(title: string, deps: ProcessingDeps = {}) {
	const provider = deps.provider ?? getDocumentIntelligenceProvider();
	if (provider.name !== 'unavailable' || !isDemoMode()) return false;
	return Boolean(findSeedEntry(await loadSeedFacts(deps.seedFactsPath), title));
}

/** Takes a job: queued, or failed with attempts left, or running with an expired lease. */
async function claimJob(db: Database, jobId: string, now: Date) {
	const [job] = await db
		.update(careProcessingJob)
		.set({
			status: 'running',
			attempts: sql`${careProcessingJob.attempts} + 1`,
			leaseUntil: new Date(now.getTime() + LEASE_MS),
			errorCode: null
		})
		.where(and(eq(careProcessingJob.id, jobId), claimable(now)))
		.returning();
	return job;
}

const claimable = (now: Date) =>
	and(
		lt(careProcessingJob.attempts, MAX_ATTEMPTS),
		or(
			inArray(careProcessingJob.status, ['queued', 'failed']),
			and(eq(careProcessingJob.status, 'running'), lt(careProcessingJob.leaseUntil, now))
		)
	);

export async function matchProvider(db: Database, circleId: string, extraction: CareExtraction) {
	const name = extraction.providerName?.trim();
	if (!name) return null;
	const providers = await db
		.select({ id: careProvider.id, name: careProvider.name })
		.from(careProvider)
		.where(eq(careProvider.circleId, circleId));
	const match = providers.find((provider) => sameProvider(provider.name, name));
	if (match) return match.id;
	const [created] = await db
		.insert(careProvider)
		.values({ circleId, name, kind: extraction.providerKind ?? 'other' })
		.returning({ id: careProvider.id });
	return created.id;
}

/** Splits a PDF text layer ("--- Page N ---" blocks) into per-page text. */
function pdfPageText(text: string, pageNo: number) {
	const blocks = text.split(/^--- Page (\d+) ---$/m);
	for (let index = 1; index < blocks.length; index += 2)
		if (Number(blocks[index]) === pageNo) return blocks[index + 1].trim();
	return pageNo === 1 ? text : '';
}

async function processClaimed(
	db: Database,
	job: typeof careProcessingJob.$inferSelect,
	deps: ProcessingDeps
) {
	const [document] = await db
		.select()
		.from(careDocument)
		.where(eq(careDocument.id, job.documentId))
		.limit(1);
	if (!document) throw new ProcessingError('document_missing', false);
	await db
		.update(careDocument)
		.set({ status: 'processing' })
		.where(eq(careDocument.id, document.id));
	const pages = await db
		.select()
		.from(careDocumentPage)
		.where(eq(careDocumentPage.documentId, document.id))
		.orderBy(asc(careDocumentPage.pageNo));
	if (!pages.length) throw new ProcessingError('no_pages', false);

	const provider = deps.provider ?? getDocumentIntelligenceProvider();
	const storage = getObjectStorageProvider();
	const inputFor = (page: (typeof pages)[number]): DocumentIntelligenceInput => {
		const object = { bucket: storageBucket(), key: page.storageKey };
		return {
			object,
			mimeType: page.mimeType,
			fileSize: page.byteSize,
			documentType: document.documentType,
			readObject: async () => {
				const result = await storage.download(object);
				return result.ok ? { ok: true, value: result.value.body } : result;
			}
		};
	};

	// Step 3: text per stored object (a multi-page PDF is one object shared by its page rows).
	const texts: string[] = [];
	const done = new Map<string, Awaited<ReturnType<typeof extractComparisonDocumentText>>>();
	for (const page of pages) {
		let extracted = done.get(page.storageKey);
		const firstOfObject = !extracted;
		if (!extracted) {
			extracted = await extractComparisonDocumentText(
				{
					documentId: document.id,
					fileName: '',
					mimeType: page.mimeType,
					cachedOcrText: page.ocrText,
					input: inputFor(page)
				},
				{ ocr: (input) => provider.extractText(input) }
			);
			done.set(page.storageKey, extracted);
		}
		if (extracted.extractionStatus === 'failed') continue;
		const isPdfLayer = extracted.extractionMethod === 'text';
		// OCR of a whole scanned PDF has no page markers, so its text is kept on the first page.
		const pageText = isPdfLayer
			? pdfPageText(extracted.extractedText, page.pageNo)
			: firstOfObject
				? extracted.extractedText
				: '';
		if (!pageText) continue;
		texts.push(`--- Page ${page.pageNo} ---\n${pageText}`);
		await db
			.update(careDocumentPage)
			.set({ ocrText: pageText, textMethod: isPdfLayer ? 'pdf_text' : 'ocr' })
			.where(eq(careDocumentPage.id, page.id));
	}

	// Steps 4–5: classify and extract in one validated call (careExtraction carries the type,
	// date and provider), or the demo fallback when no AI provider is configured.
	let extraction: CareExtraction | null = null;
	const result = await provider.extractCareFacts(inputFor(pages[0]), texts.join('\n\n'));
	if (result.ok) extraction = result.value;
	else if (result.code === 'provider_unavailable' && provider.name === 'unavailable') {
		if (isDemoMode())
			extraction = findSeedEntry(await loadSeedFacts(deps.seedFactsPath), document.title);
		if (!extraction) throw new ProcessingError('provider_unavailable', false);
	} else throw new ProcessingError(result.code, result.retryable);

	const facts = extraction.facts.filter((fact) => fact.page <= pages.length);
	await db.transaction(async (tx) => {
		const t = tx as unknown as Database;
		const providerId =
			(await matchProvider(t, document.circleId, extraction)) ?? document.providerId;
		const documentDate = extraction.documentDate ?? document.documentDate;
		const mapped = await mapExtraction(
			t,
			{
				circleId: document.circleId,
				documentId: document.id,
				documentType: extraction.documentType,
				documentDate,
				providerId
			},
			facts
		);
		await t
			.update(careDocument)
			.set({
				documentType: extraction.documentType,
				documentDate,
				language: extraction.language ?? document.language,
				providerId,
				status: mapped.needsReview ? 'needs_review' : 'ready'
			})
			.where(eq(careDocument.id, document.id));
		await t
			.update(careProcessingJob)
			.set({ status: 'done', leaseUntil: null, errorCode: null })
			.where(eq(careProcessingJob.id, job.id));
	});
	return 'done' as const;
}

/** Claims and runs one job. Returns null when the job is not claimable. */
export async function runJob(
	db: Database,
	jobId: string,
	deps: ProcessingDeps = {},
	now = new Date()
) {
	const job = await claimJob(db, jobId, now);
	if (!job) return null;
	try {
		return await processClaimed(db, job, deps);
	} catch (error) {
		const failure =
			error instanceof ProcessingError ? error : new ProcessingError('processing_failed', true);
		await db
			.update(careProcessingJob)
			.set({
				status: 'failed',
				errorCode: failure.code,
				leaseUntil: null,
				// A failure that cannot pass on retry (no provider, no pages) is not retried by the cron.
				...(failure.retryable ? {} : { attempts: MAX_ATTEMPTS })
			})
			.where(eq(careProcessingJob.id, job.id));
		await db
			.update(careDocument)
			.set({ status: 'failed' })
			.where(eq(careDocument.id, job.documentId));
		safeLog('warn', 'Document processing failed', {
			circleId: job.circleId,
			resourceType: 'care_document',
			resourceId: job.documentId,
			errorName: failure.code
		});
		return 'failed' as const;
	}
}

/** Inline processing right after upload. */
export async function processDocument(db: Database, documentId: string, deps: ProcessingDeps = {}) {
	const [job] = await db
		.select({ id: careProcessingJob.id })
		.from(careProcessingJob)
		.where(eq(careProcessingJob.documentId, documentId))
		.limit(1);
	return job ? runJob(db, job.id, deps) : null;
}

/** Cron: runs up to `limit` claimable jobs, oldest first. */
export async function processPendingJobs(
	db: Database,
	{
		limit = 5,
		now = new Date(),
		deps = {}
	}: { limit?: number; now?: Date; deps?: ProcessingDeps } = {}
) {
	const jobs = await db
		.select({ id: careProcessingJob.id })
		.from(careProcessingJob)
		.where(claimable(now))
		.orderBy(asc(careProcessingJob.createdAt))
		.limit(limit);
	const summary = { processed: 0, done: 0, failed: 0 };
	for (const job of jobs) {
		const outcome = await runJob(db, job.id, deps, now);
		if (!outcome) continue;
		summary.processed += 1;
		summary[outcome] += 1;
	}
	return summary;
}

/** Re-queues a failed document's job with fresh attempts (the "Try again" button). */
export async function requeueDocument(db: Database, circleId: string, documentId: string) {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId))
		return null;
	const [job] = await db
		.update(careProcessingJob)
		.set({ status: 'queued', attempts: 0, errorCode: null, leaseUntil: null })
		.where(
			and(
				eq(careProcessingJob.circleId, circleId),
				eq(careProcessingJob.documentId, documentId),
				eq(careProcessingJob.status, 'failed')
			)
		)
		.returning({ id: careProcessingJob.id });
	return job ?? null;
}
