import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { and, count, eq, inArray, lt, ne, or } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careDocument,
	careFact,
	careMedication,
	carePatient,
	careProvider
} from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { getActiveMembership, requireCircleAccess } from './access';
import type { Capability } from './capabilities';
import { ageFrom } from './brief/build-brief';
import { loadTimeline } from './timeline';

// Shared by the record views (home, timeline, medicines, labs, conditions, metrics).

/** The caller's circle id, or null when they have none yet. 401 when signed out. */
export async function currentCircleId(db: Database, event: Pick<RequestEvent, 'locals'>) {
	const userId = event.locals.user?.id;
	if (!userId) throw error(401, 'Please sign in to continue.');
	return (await getActiveMembership(db, userId, event.locals.selectedCircle))?.circleId ?? null;
}

/** The caller's circle, access-checked for `capability` (404 when they belong to none). */
export async function requireOwnCircle(
	db: Database,
	event: Pick<RequestEvent, 'locals'>,
	capability: Capability
) {
	const circleId = await currentCircleId(db, event);
	if (!circleId) throw error(404, 'Not found');
	return requireCircleAccess(event, circleId, capability);
}

/** Turns a service AppError into a form failure the page shows; anything else is rethrown. */
export function actionFailure(value: unknown) {
	if (value instanceof AppError) return fail(value.status, { message: value.safeMessage });
	throw value;
}

/** Where a fact came from: the document page, and whether a family member checked it. */
export type FactSource = {
	factId: string;
	documentId: string;
	pageNo: number;
	href: string;
	documentTitle: string;
	documentDate: string | null;
	providerId: string | null;
	providerName: string | null;
	verified: boolean;
};

export const isVerified = (verification: string) =>
	verification === 'verified' || verification === 'corrected';

export function sourceHref(documentId: string, pageNo: number) {
	return `/app/documents/${documentId}?page=${pageNo}`;
}

/** Non-rejected facts of this circle by id, with their document and provider. */
export async function loadFactSources(db: Database, circleId: string, factIds: string[]) {
	const sources = new Map<string, FactSource>();
	if (!factIds.length) return sources;
	const rows = await db
		.select({
			factId: careFact.id,
			documentId: careFact.documentId,
			pageNo: careFact.pageNo,
			verification: careFact.verification,
			documentTitle: careDocument.title,
			documentDate: careDocument.documentDate,
			providerId: careDocument.providerId,
			providerName: careProvider.name
		})
		.from(careFact)
		.innerJoin(careDocument, eq(careDocument.id, careFact.documentId))
		.leftJoin(careProvider, eq(careProvider.id, careDocument.providerId))
		.where(
			and(
				eq(careFact.circleId, circleId),
				inArray(careFact.id, [...new Set(factIds)]),
				ne(careFact.verification, 'rejected')
			)
		);
	for (const row of rows)
		sources.set(row.factId, {
			factId: row.factId,
			documentId: row.documentId,
			pageNo: row.pageNo,
			href: sourceHref(row.documentId, row.pageNo),
			documentTitle: row.documentTitle,
			documentDate: row.documentDate,
			providerId: row.providerId,
			providerName: row.providerName,
			verified: isVerified(row.verification)
		});
	return sources;
}

/** Newest document first. */
export function byDocumentDateDesc(a: FactSource, b: FactSource) {
	return (b.documentDate ?? '').localeCompare(a.documentDate ?? '');
}

/**
 * The review queue rule from MASTER_PROMPT section 7 step 8: unchecked facts with confidence
 * below 0.8, unreadable items, and every medication or allergy.
 */
// shortcut: duplicates the pipeline's review-queue rule for the count only; import the pipeline's query if it exports one.
const needsReview = and(
	eq(careFact.verification, 'auto'),
	or(lt(careFact.confidence, 0.8), inArray(careFact.kind, ['unreadable', 'medication', 'allergy']))
);

export async function loadHome(db: Database, circleId: string) {
	const [patient] = await db
		.select()
		.from(carePatient)
		.where(eq(carePatient.circleId, circleId))
		.limit(1);
	const [documents] = await db
		.select({ n: count() })
		.from(careDocument)
		.where(eq(careDocument.circleId, circleId));
	const [processing] = await db
		.select({ n: count() })
		.from(careDocument)
		.where(
			and(
				eq(careDocument.circleId, circleId),
				inArray(careDocument.status, ['uploaded', 'processing'])
			)
		);
	const [failed] = await db
		.select({ n: count() })
		.from(careDocument)
		.where(and(eq(careDocument.circleId, circleId), eq(careDocument.status, 'failed')));
	const [toReview] = await db
		.select({ n: count() })
		.from(careFact)
		.where(and(eq(careFact.circleId, circleId), needsReview));
	const [unconfirmed] = await db
		.select({ n: count() })
		.from(careMedication)
		.where(and(eq(careMedication.circleId, circleId), eq(careMedication.status, 'unconfirmed')));
	const [allergies] = await db
		.select({ n: count() })
		.from(careAllergy)
		.where(and(eq(careAllergy.circleId, circleId), ne(careAllergy.verification, 'rejected')));
	const timeline = await loadTimeline(db, circleId);

	return {
		patient: patient
			? {
					name: patient.displayName,
					age: ageFrom(patient.dateOfBirth),
					sex: patient.sex,
					bloodGroup: patient.bloodGroup
				}
			: null,
		counts: {
			documents: documents.n,
			processing: processing.n,
			failed: failed.n,
			toReview: toReview.n,
			unconfirmedMedicines: unconfirmed.n,
			gaps: timeline.gaps.length
		},
		allergiesRecorded: allergies.n > 0 || Boolean(patient?.noKnownAllergiesConfirmedAt),
		gaps: timeline.gaps.slice(0, 3)
	};
}
