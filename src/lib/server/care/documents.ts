import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { and, asc, count, desc, eq, gte, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { z } from 'zod';
import { error, type RequestEvent } from '@sveltejs/kit';
import { getDb, type Database } from '$lib/server/db';
import {
	careAllergy,
	careCondition,
	careDocument,
	careDocumentPage,
	careFact,
	careProcessingJob,
	careProvider
} from '$lib/server/db/schema/care';
import { recordAuditEvent } from '$lib/server/audit';
import { AppError } from '$lib/server/errors';
import { hasGrantedConsent } from '$lib/server/care/consent';
import { normalizeFilename, validateUpload } from '$lib/server/files/validation';
import {
	careStorageKey,
	getObjectStorageProvider,
	storageBucket
} from '$lib/server/integrations/storage';
import {
	careDocumentType,
	careExtraction,
	factKind,
	factValueSchemas,
	type CareDocumentType,
	type FactKind
} from '$lib/types/care';
import { getActiveMembership, requireCircleAccess, type CircleAccess } from './access';
import type { Capability } from './capabilities';
import { applyFact, detachFact, mapExtraction, refreshEncounter } from './extraction-mapper';
import { matchProvider } from './processing';
import bundledAbdmBundle from '../../../../scripts/simulated-abdm-bundle.json';

// Documents, uploads, the review queue and the simulated ABDM import (MASTER_PROMPT sections 7
// and 11). Callers have already passed requireCircleAccess; every query is scoped by circle id.

export const MAX_UPLOAD_FILES = 20;

/**
 * The caller's own circle, checked with requireCircleAccess (401 signed out, 404 no active
 * membership, 403 role lacks the capability). Pipeline routes carry no circle id in the URL.
 */
export async function requireMyCircle(event: Pick<RequestEvent, 'locals'>, capability: Capability) {
	const userId = event.locals.user?.id;
	if (!userId) throw error(401, 'Please sign in to continue.');
	const membership = await getActiveMembership(getDb(), userId, event.locals.selectedCircle);
	if (!membership) throw error(404, 'Not found');
	return requireCircleAccess(event, membership.circleId, capability);
}
const MAX_PDF_PAGES = 50;

export type UploadSource = 'caregiver_upload' | 'camera_scan';

type StoredObject = { key: string; body: Uint8Array; mimeType: string; byteSize: number };

function titleFromFilename(filename: string) {
	return (
		normalizeFilename(filename)
			.replace(/\.[a-z0-9]{1,8}$/i, '')
			.trim()
			.slice(0, 120) || 'Untitled document'
	);
}

async function pdfPageCount(body: Uint8Array) {
	try {
		const pdf = await PDFDocument.load(body, { ignoreEncryption: true, updateMetadata: false });
		return pdf.getPageCount();
	} catch {
		throw new AppError('VALIDATION_ERROR', 'This PDF could not be opened. Try another file.');
	}
}

const sha256 = (body: Uint8Array) => createHash('sha256').update(body).digest('hex');

/** Uploads every object, then writes the rows in one transaction; storage is cleaned up on failure. */
async function storeDocument(
	db: Database,
	access: CircleAccess,
	input: {
		documentId: string;
		title: string;
		source: (typeof careDocument.$inferInsert)['source'];
		objects: StoredObject[];
		/** Page rows: each points at one stored object (all pages of a PDF share it). */
		pages: Array<{ pageNo: number; objectIndex: number }>;
		queueJob: boolean;
		extra?: (tx: Database) => Promise<void>;
	}
) {
	const storage = getObjectStorageProvider();
	const bucket = storageBucket();
	const uploaded: string[] = [];
	const retireAll = () =>
		Promise.all(uploaded.map((key) => storage.retire({ bucket, key }).catch(() => undefined)));
	const hashes = input.objects.map((object) => sha256(object.body));
	for (const [index, object] of input.objects.entries()) {
		const result = await storage.upload({ bucket, key: object.key }, object.body, {
			contentType: object.mimeType,
			byteSize: object.byteSize,
			checksum: hashes[index]
		});
		if (!result.ok) {
			await retireAll();
			throw new AppError('INTEGRATION_FAILURE', 'Page upload failed.', {
				safeMessage: 'The pages could not be saved. Please try again.'
			});
		}
		uploaded.push(object.key);
	}
	try {
		await db.transaction(async (tx) => {
			const t = tx as unknown as Database;
			await t.insert(careDocument).values({
				id: input.documentId,
				circleId: access.circleId,
				title: input.title,
				source: input.source,
				pageCount: input.pages.length,
				status: 'uploaded',
				uploadedBy: access.userId
			});
			await t.insert(careDocumentPage).values(
				input.pages.map((page) => {
					const object = input.objects[page.objectIndex];
					return {
						circleId: access.circleId,
						documentId: input.documentId,
						pageNo: page.pageNo,
						storageKey: object.key,
						mimeType: object.mimeType,
						byteSize: object.byteSize,
						sha256: hashes[page.objectIndex]
					};
				})
			);
			if (input.queueJob)
				await t
					.insert(careProcessingJob)
					.values({ circleId: access.circleId, documentId: input.documentId });
			await input.extra?.(t);
			await recordAuditEvent(t, {
				action: 'document.uploaded',
				actorId: access.userId,
				circleId: access.circleId,
				resourceType: 'care_document',
				resourceId: input.documentId,
				metadata: { pageCount: input.pages.length, origin: input.source }
			});
		});
	} catch (error) {
		await retireAll();
		if (error instanceof AppError) throw error;
		throw new AppError('INTERNAL_ERROR', 'Document rows could not be saved.');
	}
	return hashes;
}

/**
 * One document from an upload or camera scan: one PDF (its pages become page rows), or up to 20
 * photos (one page each). Every file passes validateUpload. Duplicates are flagged, not refused.
 */
export async function createUploadedDocument(
	db: Database,
	access: CircleAccess,
	input: { files: File[]; title?: string; source: UploadSource }
) {
	if (!(await hasGrantedConsent(db, access.circleId)))
		throw new AppError(
			'CONFLICT',
			'Consent is needed before adding records. Record it on the Consent page.'
		);
	const files = input.files.filter((file) => file.size > 0 || file.name);
	if (!files.length) throw new AppError('VALIDATION_ERROR', 'Choose at least one file or photo.');
	if (files.length > MAX_UPLOAD_FILES)
		throw new AppError('VALIDATION_ERROR', `Upload at most ${MAX_UPLOAD_FILES} pages at a time.`);
	const validated = [];
	for (const file of files) validated.push(await validateUpload(file));
	const isPdf = validated.some((file) => file.mimeType === 'application/pdf');
	if (isPdf && files.length > 1)
		throw new AppError('VALIDATION_ERROR', 'Upload one PDF at a time, or several photos together.');

	const documentId = randomUUID();
	const objects: StoredObject[] = [];
	for (const [index, file] of files.entries()) {
		const body = new Uint8Array(await file.arrayBuffer());
		objects.push({
			key: careStorageKey(access.circleId, documentId, index + 1, validated[index].extension),
			body,
			mimeType: validated[index].mimeType,
			byteSize: validated[index].byteSize
		});
	}
	let pages: Array<{ pageNo: number; objectIndex: number }>;
	if (isPdf) {
		const pageCount = await pdfPageCount(objects[0].body);
		if (pageCount < 1) throw new AppError('VALIDATION_ERROR', 'This PDF has no pages.');
		if (pageCount > MAX_PDF_PAGES)
			throw new AppError('VALIDATION_ERROR', `PDFs can have at most ${MAX_PDF_PAGES} pages.`);
		pages = Array.from({ length: pageCount }, (_, index) => ({
			pageNo: index + 1,
			objectIndex: 0
		}));
	} else pages = objects.map((_, index) => ({ pageNo: index + 1, objectIndex: index }));

	const hashes = objects.map((object) => sha256(object.body));
	const [duplicate] = await db
		.select({ documentId: careDocumentPage.documentId })
		.from(careDocumentPage)
		.where(
			and(eq(careDocumentPage.circleId, access.circleId), inArray(careDocumentPage.sha256, hashes))
		)
		.limit(1);

	const title = input.title?.trim().slice(0, 120) || titleFromFilename(files[0].name);
	await storeDocument(db, access, {
		documentId,
		title,
		source: input.source,
		objects,
		pages,
		queueJob: true
	});
	return { documentId, duplicateOf: duplicate?.documentId ?? null };
}

export const documentFilters = z.object({
	provider: z.string().uuid().optional().catch(undefined),
	type: careDocumentType.optional().catch(undefined),
	from: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional()
		.catch(undefined),
	to: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional()
		.catch(undefined)
});
export type DocumentFilters = z.infer<typeof documentFilters>;

/** Review queue rule as SQL (mirrors needsReview in extraction-mapper.ts). */
const inReviewQueue = and(
	eq(careFact.verification, 'auto'),
	or(inArray(careFact.kind, ['unreadable', 'medication', 'allergy']), lt(careFact.confidence, 0.8))
);

export async function listDocuments(db: Database, circleId: string, filters: DocumentFilters) {
	const conditions: SQL[] = [eq(careDocument.circleId, circleId)];
	if (filters.provider) conditions.push(eq(careDocument.providerId, filters.provider));
	if (filters.type) conditions.push(eq(careDocument.documentType, filters.type));
	if (filters.from) conditions.push(gte(careDocument.documentDate, filters.from));
	if (filters.to) conditions.push(lte(careDocument.documentDate, filters.to));
	const [documents, providers, reviewCounts] = await Promise.all([
		db
			.select({
				id: careDocument.id,
				title: careDocument.title,
				documentType: careDocument.documentType,
				documentDate: careDocument.documentDate,
				source: careDocument.source,
				status: careDocument.status,
				pageCount: careDocument.pageCount,
				providerName: careProvider.name,
				createdAt: careDocument.createdAt
			})
			.from(careDocument)
			.leftJoin(careProvider, eq(careProvider.id, careDocument.providerId))
			.where(and(...conditions))
			.orderBy(sql`${careDocument.documentDate} desc nulls last`, desc(careDocument.createdAt)),
		db
			.select({ id: careProvider.id, name: careProvider.name })
			.from(careProvider)
			.where(eq(careProvider.circleId, circleId))
			.orderBy(asc(careProvider.name)),
		db
			.select({ documentId: careFact.documentId, total: count() })
			.from(careFact)
			.where(and(eq(careFact.circleId, circleId), inReviewQueue))
			.groupBy(careFact.documentId)
	]);
	const toReview = new Map(reviewCounts.map((row) => [row.documentId, row.total]));
	return {
		documents: documents.map((document) => ({
			...document,
			toReview: toReview.get(document.id) ?? 0
		})),
		providers
	};
}

export async function getDocumentDetail(db: Database, circleId: string, documentId: string) {
	if (!z.string().uuid().safeParse(documentId).success) return null;
	const [document] = await db
		.select({
			id: careDocument.id,
			title: careDocument.title,
			documentType: careDocument.documentType,
			documentDate: careDocument.documentDate,
			source: careDocument.source,
			status: careDocument.status,
			language: careDocument.language,
			pageCount: careDocument.pageCount,
			providerName: careProvider.name,
			createdAt: careDocument.createdAt
		})
		.from(careDocument)
		.leftJoin(careProvider, eq(careProvider.id, careDocument.providerId))
		.where(and(eq(careDocument.id, documentId), eq(careDocument.circleId, circleId)))
		.limit(1);
	if (!document) return null;
	const [pages, facts, [job]] = await Promise.all([
		db
			.select({
				id: careDocumentPage.id,
				pageNo: careDocumentPage.pageNo,
				mimeType: careDocumentPage.mimeType
			})
			.from(careDocumentPage)
			.where(
				and(eq(careDocumentPage.documentId, documentId), eq(careDocumentPage.circleId, circleId))
			)
			.orderBy(asc(careDocumentPage.pageNo)),
		db
			.select({
				id: careFact.id,
				pageNo: careFact.pageNo,
				kind: careFact.kind,
				value: careFact.value,
				sourceQuote: careFact.sourceQuote,
				confidence: careFact.confidence,
				verification: careFact.verification
			})
			.from(careFact)
			.where(and(eq(careFact.documentId, documentId), eq(careFact.circleId, circleId)))
			.orderBy(asc(careFact.pageNo), asc(careFact.createdAt)),
		db
			.select({ status: careProcessingJob.status, errorCode: careProcessingJob.errorCode })
			.from(careProcessingJob)
			.where(
				and(eq(careProcessingJob.documentId, documentId), eq(careProcessingJob.circleId, circleId))
			)
			.limit(1)
	]);
	return { document, pages, facts, job: job ?? null };
}

export async function listReviewQueue(db: Database, circleId: string) {
	return db
		.select({
			id: careFact.id,
			kind: careFact.kind,
			value: careFact.value,
			sourceQuote: careFact.sourceQuote,
			confidence: careFact.confidence,
			pageNo: careFact.pageNo,
			documentId: careFact.documentId,
			documentTitle: careDocument.title,
			documentDate: careDocument.documentDate,
			pageId: careDocumentPage.id,
			pageMimeType: careDocumentPage.mimeType
		})
		.from(careFact)
		.innerJoin(careDocument, eq(careDocument.id, careFact.documentId))
		.leftJoin(
			careDocumentPage,
			and(
				eq(careDocumentPage.documentId, careFact.documentId),
				eq(careDocumentPage.pageNo, careFact.pageNo)
			)
		)
		.where(and(eq(careFact.circleId, circleId), inReviewQueue))
		.orderBy(
			sql`${careDocument.documentDate} desc nulls last`,
			asc(careFact.pageNo),
			asc(careFact.createdAt)
		)
		.limit(200);
}

export const reviewInput = z.discriminatedUnion('decision', [
	z.object({ decision: z.literal('verify'), factId: z.string().uuid() }),
	z.object({ decision: z.literal('reject'), factId: z.string().uuid() }),
	z.object({
		decision: z.literal('correct'),
		factId: z.string().uuid(),
		kind: factKind.exclude(['unreadable']).optional(),
		value: z.record(z.string(), z.string())
	})
]);
export type ReviewInput = z.infer<typeof reviewInput>;

/** Form strings → a value of the fact's kind; blanks are dropped and the shape is validated. */
export function correctedValue(
	kind: Exclude<FactKind, 'unreadable'>,
	fields: Record<string, string>
) {
	const schema = factValueSchemas[kind];
	const value: Record<string, string> = {};
	for (const key of Object.keys(schema.shape)) {
		const text = fields[key]?.trim();
		if (text) value[key] = text;
	}
	const parsed = schema.safeParse(value);
	if (!parsed.success)
		throw new AppError('VALIDATION_ERROR', 'Fill in the required fields with what the page says.');
	return parsed.data as Record<string, unknown>;
}

/** Owner review: verify, correct (keeping the first extracted value) or reject one fact. */
export async function reviewFact(db: Database, access: CircleAccess, input: ReviewInput) {
	const [fact] = await db
		.select()
		.from(careFact)
		.where(and(eq(careFact.id, input.factId), eq(careFact.circleId, access.circleId)))
		.limit(1);
	if (!fact) throw new AppError('NOT_FOUND', 'This item was not found.');
	const [document] = await db
		.select()
		.from(careDocument)
		.where(and(eq(careDocument.id, fact.documentId), eq(careDocument.circleId, access.circleId)))
		.limit(1);
	if (!document) throw new AppError('NOT_FOUND', 'This item was not found.');
	const ctx = {
		circleId: access.circleId,
		documentId: document.id,
		documentType: document.documentType as CareDocumentType,
		documentDate: document.documentDate,
		providerId: document.providerId
	};
	const checked = { verifiedBy: access.userId, verifiedAt: new Date() };

	let kind = fact.kind;
	let value = fact.value;
	if (input.decision === 'correct') {
		if (fact.kind !== 'unreadable' && input.kind && input.kind !== fact.kind)
			throw new AppError('VALIDATION_ERROR', 'Only unreadable items can change their type.');
		const next = fact.kind === 'unreadable' ? input.kind : fact.kind;
		if (!next) throw new AppError('VALIDATION_ERROR', 'Choose what kind of item this is.');
		kind = next;
		value = correctedValue(next, input.value);
	}

	await db.transaction(async (tx) => {
		const t = tx as unknown as Database;
		if (input.decision === 'verify') {
			await t
				.update(careFact)
				.set({ verification: 'verified', ...checked })
				.where(eq(careFact.id, fact.id));
			for (const table of [careCondition, careAllergy] as const)
				await t
					.update(table)
					.set({ verification: 'verified' })
					.where(
						and(
							eq(table.circleId, access.circleId),
							eq(table.verification, 'auto'),
							sql`${fact.id}::uuid = any(${table.factIds})`
						)
					);
		} else {
			await detachFact(t, access.circleId, fact.id);
			const [updated] = await t
				.update(careFact)
				.set(
					input.decision === 'reject'
						? { verification: 'rejected', ...checked }
						: {
								kind,
								value,
								originalValue: fact.originalValue ?? fact.value,
								verification: 'corrected',
								...checked
							}
				)
				.where(eq(careFact.id, fact.id))
				.returning();
			await applyFact(t, ctx, updated);
			await refreshEncounter(t, ctx);
		}
		const [{ remaining }] = await t
			.select({ remaining: count() })
			.from(careFact)
			.where(and(eq(careFact.documentId, document.id), inReviewQueue));
		if (remaining === 0 && document.status === 'needs_review')
			await t.update(careDocument).set({ status: 'ready' }).where(eq(careDocument.id, document.id));
		await recordAuditEvent(t, {
			action: 'fact.reviewed',
			actorId: access.userId,
			circleId: access.circleId,
			resourceType: 'care_fact',
			resourceId: fact.id,
			metadata: { decision: input.decision }
		});
	});
}

// --- Simulated ABDM import (MASTER_PROMPT section 11). Clearly labelled as simulated: no real
// ABHA or ABDM connection exists. Documents get source = simulated_abdm.

export const simulatedAbdmBundle = z.object({
	documents: z
		.array(
			z.object({
				title: z.string().trim().min(1).max(120),
				/** Plain English text rendered into the stored PDF page(s). */
				text: z.string().max(20_000),
				extraction: careExtraction
			})
		)
		.min(1)
		.max(20)
});
export type SimulatedAbdmBundle = z.infer<typeof simulatedAbdmBundle>;

/**
 * The simulated ABDM bundle: scripts/simulated-abdm-bundle.json, imported as a JSON module so the
 * server build carries it; a path reads that file from disk instead (tests).
 */
export async function loadSimulatedAbdmBundle(file?: string) {
	try {
		const raw: unknown = file ? JSON.parse(await readFile(file, 'utf8')) : bundledAbdmBundle;
		const parsed = simulatedAbdmBundle.safeParse(raw);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

/** A watermarked PDF of the bundle text (Helvetica, so characters outside Latin-1 become '?'). */
async function simulatedRecordPdf(title: string, text: string) {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	const latin1 = (value: string) => value.replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
	const lines = latin1(text)
		.split(/\r?\n/)
		.flatMap((line) => {
			const out: string[] = [];
			let current = '';
			for (const word of line.split(' ')) {
				const next = current ? `${current} ${word}` : word;
				if (font.widthOfTextAtSize(next, 11) > 495 && current) {
					out.push(current);
					current = word;
				} else current = next;
			}
			out.push(current);
			return out;
		});
	const perPage = 52;
	for (let start = 0; start === 0 || start < lines.length; start += perPage) {
		const page = pdf.addPage([595, 842]);
		page.drawText('SIMULATED ABDM RECORD - SYNTHETIC - FOR DEMO', {
			x: 50,
			y: 800,
			size: 10,
			font: bold,
			color: rgb(0.83, 0.27, 0.18)
		});
		page.drawText(latin1(title), { x: 50, y: 778, size: 14, font: bold });
		lines
			.slice(start, start + perPage)
			.forEach((line, index) =>
				page.drawText(line, { x: 50, y: 752 - index * 13.5, size: 11, font })
			);
	}
	return pdf.save();
}

/** Imports each bundle document once (matched by title among earlier simulated imports). */
export async function importSimulatedAbdm(
	db: Database,
	access: CircleAccess,
	bundle: SimulatedAbdmBundle
) {
	if (!(await hasGrantedConsent(db, access.circleId)))
		throw new AppError(
			'CONFLICT',
			'Consent is needed before adding records. Record it on the Consent page.'
		);
	const existing = await db
		.select({ title: careDocument.title })
		.from(careDocument)
		.where(
			and(eq(careDocument.circleId, access.circleId), eq(careDocument.source, 'simulated_abdm'))
		);
	const seen = new Set(existing.map((row) => row.title));
	let imported = 0;
	for (const entry of bundle.documents) {
		if (seen.has(entry.title)) continue;
		const body = await simulatedRecordPdf(entry.title, entry.text);
		const pageCount = await pdfPageCount(body);
		const documentId = randomUUID();
		const extraction = entry.extraction;
		await storeDocument(db, access, {
			documentId,
			title: entry.title,
			source: 'simulated_abdm',
			objects: [
				{
					key: careStorageKey(access.circleId, documentId, 1, 'pdf'),
					body,
					mimeType: 'application/pdf',
					byteSize: body.byteLength
				}
			],
			pages: Array.from({ length: pageCount }, (_, index) => ({
				pageNo: index + 1,
				objectIndex: 0
			})),
			queueJob: false,
			extra: async (t) => {
				const providerId = await matchProvider(t, access.circleId, extraction);
				const mapped = await mapExtraction(
					t,
					{
						circleId: access.circleId,
						documentId,
						documentType: extraction.documentType,
						documentDate: extraction.documentDate ?? null,
						providerId
					},
					extraction.facts.filter((fact) => fact.page <= pageCount)
				);
				await t
					.update(careDocument)
					.set({
						documentType: extraction.documentType,
						documentDate: extraction.documentDate ?? null,
						language: extraction.language ?? null,
						providerId,
						status: mapped.needsReview ? 'needs_review' : 'ready'
					})
					.where(eq(careDocument.id, documentId));
			}
		});
		seen.add(entry.title);
		imported += 1;
	}
	return { imported, skipped: bundle.documents.length - imported };
}
