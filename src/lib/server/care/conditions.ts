import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '$lib/server/db';
import { careAllergy, careCondition, carePatient } from '$lib/server/db/schema/care';
import { recordAuditEvent } from '$lib/server/audit';
import { AppError } from '$lib/server/errors';
import type { CircleAccess } from './access';
import { byDocumentDateDesc, isVerified, loadFactSources, type FactSource } from './home';

/** Same three states as the brief: listed, none confirmed by the owner, or nothing recorded. */
export function allergyStatus(allergyCount: number, noKnownAllergiesConfirmedAt: Date | null) {
	if (allergyCount > 0) return 'listed' as const;
	return noKnownAllergiesConfirmedAt ? ('none_confirmed' as const) : ('none_recorded' as const);
}

const sourcesOf = (factIds: string[], sources: Map<string, FactSource>) =>
	factIds
		.map((id) => sources.get(id))
		.filter((source): source is FactSource => Boolean(source))
		.sort(byDocumentDateDesc);

export async function loadConditionsAndAllergies(db: Database, circleId: string) {
	const conditions = await db
		.select()
		.from(careCondition)
		.where(and(eq(careCondition.circleId, circleId), ne(careCondition.verification, 'rejected')));
	const allergies = await db
		.select()
		.from(careAllergy)
		.where(and(eq(careAllergy.circleId, circleId), ne(careAllergy.verification, 'rejected')));
	const [patient] = await db
		.select({ confirmedAt: carePatient.noKnownAllergiesConfirmedAt })
		.from(carePatient)
		.where(eq(carePatient.circleId, circleId))
		.limit(1);
	const sources = await loadFactSources(db, circleId, [
		...conditions.flatMap((row) => row.factIds),
		...allergies.flatMap((row) => row.factIds)
	]);
	const confirmedAt = patient?.confirmedAt ?? null;

	return {
		conditions: conditions
			.map((row) => ({
				id: row.id,
				text: row.text,
				firstDocumentedDate: row.firstDocumentedDate,
				lastDocumentedDate: row.lastDocumentedDate,
				verified: isVerified(row.verification),
				sources: sourcesOf(row.factIds, sources)
			}))
			.sort((a, b) => (b.lastDocumentedDate ?? '').localeCompare(a.lastDocumentedDate ?? '')),
		allergies: allergies
			.map((row) => ({
				id: row.id,
				substance: row.substance,
				reaction: row.reaction,
				recordedBy: row.recordedBy,
				verified: isVerified(row.verification),
				sources: sourcesOf(row.factIds, sources)
			}))
			.sort((a, b) => a.substance.localeCompare(b.substance)),
		allergyStatus: allergyStatus(allergies.length, confirmedAt),
		noKnownAllergiesConfirmedAt: confirmedAt?.toISOString() ?? null
	};
}

export const allergyInput = z.object({
	substance: z
		.string({ message: 'Enter the substance.' })
		.trim()
		.min(1, 'Enter the substance.')
		.max(200, 'Keep the substance under 200 characters.'),
	reaction: z
		.string()
		.trim()
		.max(200, 'Keep the reaction under 200 characters.')
		.optional()
		.transform((value) => value || null)
});

function check<T>(schema: z.ZodType<T>, input: unknown) {
	const parsed = schema.safeParse(input);
	if (!parsed.success)
		throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
	return parsed.data;
}

/**
 * A caregiver-recorded allergy (checked by the family, so verified). Recording one clears an
 * earlier "no known allergies" confirmation, since the two cannot both be true.
 */
export async function addAllergy(
	db: Database,
	access: CircleAccess,
	input: unknown,
	requestId?: string
) {
	const { substance, reaction } = check(allergyInput, input);
	const existing = await db
		.select({ substance: careAllergy.substance })
		.from(careAllergy)
		.where(
			and(eq(careAllergy.circleId, access.circleId), ne(careAllergy.verification, 'rejected'))
		);
	if (existing.some((row) => row.substance.trim().toLowerCase() === substance.toLowerCase()))
		throw new AppError('CONFLICT', 'This allergy is already listed.');
	const row = await db.transaction(async (tx) => {
		const [created] = await tx
			.insert(careAllergy)
			.values({
				circleId: access.circleId,
				substance,
				reaction,
				recordedBy: 'caregiver',
				verification: 'verified'
			})
			.returning({ id: careAllergy.id });
		await tx
			.update(carePatient)
			.set({ noKnownAllergiesConfirmedAt: null })
			.where(eq(carePatient.circleId, access.circleId));
		return created;
	});
	await recordAuditEvent(db, {
		action: 'allergy_added',
		actorId: access.userId,
		circleId: access.circleId,
		resourceType: 'care_allergy',
		resourceId: row.id,
		requestId
	});
	return row;
}

/** Only possible while no allergy is listed; the owner says it explicitly. */
export async function confirmNoKnownAllergies(
	db: Database,
	access: CircleAccess,
	requestId?: string,
	now = new Date()
) {
	const listed = await db
		.select({ id: careAllergy.id })
		.from(careAllergy)
		.where(and(eq(careAllergy.circleId, access.circleId), ne(careAllergy.verification, 'rejected')))
		.limit(1);
	if (listed.length)
		throw new AppError(
			'CONFLICT',
			'Allergies are listed in the records, so "no known allergies" cannot be confirmed.'
		);
	const [patient] = await db
		.update(carePatient)
		.set({ noKnownAllergiesConfirmedAt: now })
		.where(eq(carePatient.circleId, access.circleId))
		.returning({ id: carePatient.id });
	if (!patient) throw new AppError('NOT_FOUND', 'Add the patient profile first.');
	await recordAuditEvent(db, {
		action: 'no_known_allergies_confirmed',
		actorId: access.userId,
		circleId: access.circleId,
		resourceType: 'care_patient',
		resourceId: patient.id,
		requestId
	});
	return { confirmedAt: now };
}
