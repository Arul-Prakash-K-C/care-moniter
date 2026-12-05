import { and, eq, ne, sql } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careCondition,
	careEncounter,
	careFact,
	careLabResult,
	careMedication
} from '$lib/server/db/schema/care';
import type {
	AdmissionValue,
	AllergyValue,
	CareDocumentType,
	ConditionValue,
	ExtractedFact,
	FactKind,
	LabResultValue,
	MedicationValue
} from '$lib/types/care';
import { computeCompleteness } from './completeness';
import {
	genericName,
	isBloodThinning,
	medicineDisplayName,
	normaliseTestName,
	toIsoDate
} from './normalise';

// MASTER_PROMPT section 7 step 7: facts → care_medication, care_condition, care_allergy,
// care_lab_result and care_encounter, merged by normalised key with fact_ids appended.

export type MapContext = {
	circleId: string;
	documentId: string;
	documentType: CareDocumentType;
	documentDate: string | null;
	providerId: string | null;
};

type FactRow = typeof careFact.$inferSelect;

/** Review queue rule: low confidence, unreadable, and every medication or allergy. */
export function needsReview(fact: { kind: FactKind; confidence: number }) {
	return (
		fact.kind === 'unreadable' ||
		fact.kind === 'medication' ||
		fact.kind === 'allergy' ||
		fact.confidence < 0.8
	);
}

const encounterKind: Partial<Record<CareDocumentType, 'admission' | 'visit' | 'test'>> = {
	discharge_summary: 'admission',
	consultation_note: 'visit',
	prescription: 'visit',
	lab_report: 'test',
	imaging_report: 'test'
};

const lower = (value: string) => value.trim().toLowerCase();
const earliest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);
const latest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const isChecked = (fact: FactRow) =>
	fact.verification === 'verified' || fact.verification === 'corrected';

/** Merges one fact into the derived record tables. Rejected facts are never applied. */
export async function applyFact(db: Database, ctx: MapContext, fact: FactRow) {
	if (fact.verification === 'rejected') return;
	const seen = ctx.documentDate;

	if (fact.kind === 'medication') {
		const value = fact.value as MedicationValue;
		const generic = genericName(value.name_as_written);
		const details = {
			displayName: medicineDisplayName(value.name_as_written),
			strength: value.strength ?? null,
			form: value.form ?? null,
			dose: value.dose ?? null,
			frequency: value.frequency ?? null,
			route: value.route ?? null,
			prescriberProviderId: ctx.providerId
		};
		const [existing] = await db
			.select()
			.from(careMedication)
			.where(
				and(eq(careMedication.circleId, ctx.circleId), eq(careMedication.genericName, generic))
			)
			.limit(1);
		if (!existing) {
			await db.insert(careMedication).values({
				circleId: ctx.circleId,
				genericName: generic,
				...details,
				firstSeenDate: seen,
				lastSeenDate: seen,
				isBloodThinning: isBloodThinning(generic),
				factIds: [fact.id]
			});
			return;
		}
		// The latest record's details win; status is only ever set by the owner.
		const newer = !existing.lastSeenDate || (seen !== null && seen >= existing.lastSeenDate);
		await db
			.update(careMedication)
			.set({
				...(newer ? details : {}),
				firstSeenDate: earliest(existing.firstSeenDate, seen),
				lastSeenDate: latest(existing.lastSeenDate, seen),
				factIds: [...new Set([...existing.factIds, fact.id])]
			})
			.where(eq(careMedication.id, existing.id));
		return;
	}

	if (fact.kind === 'condition') {
		const text = (fact.value as ConditionValue).text_as_written.trim();
		const [existing] = await db
			.select()
			.from(careCondition)
			.where(
				and(
					eq(careCondition.circleId, ctx.circleId),
					sql`lower(${careCondition.text}) = ${lower(text)}`
				)
			)
			.limit(1);
		if (!existing) {
			await db.insert(careCondition).values({
				circleId: ctx.circleId,
				text,
				firstDocumentedDate: seen,
				lastDocumentedDate: seen,
				factIds: [fact.id],
				verification: isChecked(fact) ? fact.verification : 'auto'
			});
			return;
		}
		await db
			.update(careCondition)
			.set({
				firstDocumentedDate: earliest(existing.firstDocumentedDate, seen),
				lastDocumentedDate: latest(existing.lastDocumentedDate, seen),
				factIds: [...new Set([...existing.factIds, fact.id])],
				...(isChecked(fact) ? { verification: fact.verification } : {})
			})
			.where(eq(careCondition.id, existing.id));
		return;
	}

	if (fact.kind === 'allergy') {
		const value = fact.value as AllergyValue;
		const substance = value.substance_as_written.trim();
		const [existing] = await db
			.select()
			.from(careAllergy)
			.where(
				and(
					eq(careAllergy.circleId, ctx.circleId),
					sql`lower(${careAllergy.substance}) = ${lower(substance)}`
				)
			)
			.limit(1);
		if (!existing) {
			await db.insert(careAllergy).values({
				circleId: ctx.circleId,
				substance,
				reaction: value.reaction_as_written ?? null,
				recordedBy: 'document',
				factIds: [fact.id],
				verification: isChecked(fact) ? fact.verification : 'auto'
			});
			return;
		}
		await db
			.update(careAllergy)
			.set({
				reaction: existing.reaction ?? value.reaction_as_written ?? null,
				factIds: [...new Set([...existing.factIds, fact.id])],
				...(isChecked(fact) ? { verification: fact.verification } : {})
			})
			.where(eq(careAllergy.id, existing.id));
		return;
	}

	if (fact.kind === 'lab_result') {
		const value = fact.value as LabResultValue;
		await db.insert(careLabResult).values({
			circleId: ctx.circleId,
			testName: value.test_as_written,
			normalisedTest: normaliseTestName(value.test_as_written),
			value: value.value,
			unit: value.unit ?? null,
			referenceRangeText: value.reference_range_as_printed ?? null,
			flagAsPrinted: value.flag_as_printed ?? null,
			sampleDate: toIsoDate(value.sample_date) ?? seen,
			factId: fact.id
		});
	}
	// admission, procedure, advice, follow_up and unreadable live on the fact and the encounter.
}

/** Undoes applyFact for one fact (before a correction is re-applied, or when it is rejected). */
export async function detachFact(db: Database, circleId: string, factId: string) {
	await db
		.delete(careLabResult)
		.where(and(eq(careLabResult.circleId, circleId), eq(careLabResult.factId, factId)));
	for (const table of [careMedication, careCondition, careAllergy] as const) {
		const holds = and(eq(table.circleId, circleId), sql`${factId}::uuid = any(${table.factIds})`);
		// A row built only from this fact goes; caregiver-added rows (no facts) are never touched.
		// The delete runs first so the array_remove below only touches rows that keep other facts.
		await db.delete(table).where(and(holds, sql`cardinality(${table.factIds}) = 1`));
		await db
			.update(table)
			.set({ factIds: sql`array_remove(${table.factIds}, ${factId}::uuid)` } as never)
			.where(holds);
	}
}

/** Creates or refreshes the document's encounter and its completeness from non-rejected facts. */
export async function refreshEncounter(db: Database, ctx: MapContext) {
	const kind = encounterKind[ctx.documentType];
	const [existing] = await db
		.select({ id: careEncounter.id })
		.from(careEncounter)
		.where(
			and(
				eq(careEncounter.circleId, ctx.circleId),
				sql`${ctx.documentId}::uuid = any(${careEncounter.documentIds})`
			)
		)
		.limit(1);
	if (!kind) {
		if (existing) await db.delete(careEncounter).where(eq(careEncounter.id, existing.id));
		return;
	}
	const facts = await db
		.select({ kind: careFact.kind, value: careFact.value })
		.from(careFact)
		.where(and(eq(careFact.documentId, ctx.documentId), ne(careFact.verification, 'rejected')));
	const admission = facts.find((fact) => fact.kind === 'admission')?.value as
		AdmissionValue | undefined;
	// shortcut: one encounter per document; merge visits across documents when the timeline needs it.
	const values = {
		providerId: ctx.providerId,
		kind,
		startDate: toIsoDate(admission?.admit_date) ?? ctx.documentDate,
		endDate: toIsoDate(admission?.discharge_date) ?? null,
		completeness: kind === 'test' ? null : computeCompleteness(facts.map((fact) => fact.kind))
	};
	if (existing) await db.update(careEncounter).set(values).where(eq(careEncounter.id, existing.id));
	else
		await db
			.insert(careEncounter)
			.values({ circleId: ctx.circleId, documentIds: [ctx.documentId], ...values });
}

/** Inserts the document's facts, maps them and refreshes its encounter. */
export async function mapExtraction(db: Database, ctx: MapContext, facts: ExtractedFact[]) {
	const rows = facts.length
		? await db
				.insert(careFact)
				.values(
					facts.map((fact) => ({
						circleId: ctx.circleId,
						documentId: ctx.documentId,
						pageNo: fact.page,
						kind: fact.kind,
						value: fact.value as Record<string, unknown>,
						sourceQuote: fact.sourceQuote.slice(0, 200),
						confidence: Math.round(fact.confidence * 100) / 100
					}))
				)
				.returning()
		: [];
	for (const row of rows) await applyFact(db, ctx, row);
	await refreshEncounter(db, ctx);
	return { facts: rows, needsReview: rows.some(needsReview) };
}
