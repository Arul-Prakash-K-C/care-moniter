import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '$lib/server/db';
import { careDocument, careFact, careMedication, careProvider } from '$lib/server/db/schema/care';
import { recordAuditEvent } from '$lib/server/audit';
import { AppError } from '$lib/server/errors';
import type { CircleAccess } from './access';
import { byDocumentDateDesc, loadFactSources, sourceHref, type FactSource } from './home';

// MASTER_PROMPT section 7, medication status rules. Every note here is a fact about the records
// ("on this prescription", "not on that one", "listed by 2 providers"), never advice. Nothing
// here changes a status: only the owner does, through setMedicationStatus.

/** A document that lists at least one (non-rejected) medicine: a prescription in effect. */
export type PrescriptionDoc = {
	id: string;
	providerId: string | null;
	providerName: string | null;
	date: string | null;
};

export type MedicationNote =
	| { kind: 'on_latest'; providerName: string; date: string | null; href: string }
	| { kind: 'not_on_newer'; providerName: string; date: string | null; href: string }
	| { kind: 'listed_by_providers'; count: number };

/**
 * Notes for one medicine. `listedIn` are the prescription documents that list it, `all` every
 * prescription document in the circle, `providerCount` the distinct providers that list the same
 * generic (across rows).
 * - Per provider, if their latest prescription lists it: "On latest prescription from P, date".
 * - If their latest prescription is newer than every listing of it and does not list it:
 *   "Not on the newer prescription from P, date". It is never auto-stopped.
 * - Two or more providers: "Listed by N providers. Confirm."
 */
export function medicationNotes(
	listedIn: PrescriptionDoc[],
	all: PrescriptionDoc[],
	providerCount: number
): MedicationNote[] {
	const notes: MedicationNote[] = [];
	const listedIds = new Set(listedIn.map((doc) => doc.id));
	const lastListed = listedIn
		.map((doc) => doc.date ?? '')
		.sort()
		.at(-1);
	const latestByProvider = new Map<string, PrescriptionDoc>();
	for (const doc of all) {
		// shortcut: documents without a provider take no part in the provider notes; they gain one when the owner sets the provider on review.
		if (!doc.providerId || !doc.providerName) continue;
		const current = latestByProvider.get(doc.providerId);
		if (!current || (doc.date ?? '') > (current.date ?? ''))
			latestByProvider.set(doc.providerId, doc);
		else if ((doc.date ?? '') === (current.date ?? '') && listedIds.has(doc.id))
			latestByProvider.set(doc.providerId, doc);
	}
	const latest = [...latestByProvider.values()].sort((a, b) =>
		(b.date ?? '').localeCompare(a.date ?? '')
	);
	for (const doc of latest) {
		const base = { providerName: doc.providerName!, date: doc.date, href: sourceHref(doc.id, 1) };
		if (listedIds.has(doc.id)) notes.push({ kind: 'on_latest', ...base });
		else if (doc.date && lastListed !== undefined && doc.date > lastListed)
			notes.push({ kind: 'not_on_newer', ...base });
	}
	if (providerCount >= 2) notes.push({ kind: 'listed_by_providers', count: providerCount });
	return notes;
}

/** Blood-thinning medicines first (the only use of the flag), then by name. */
export function compareMedicines(
	a: { isBloodThinning: boolean; displayName: string },
	b: { isBloodThinning: boolean; displayName: string }
) {
	if (a.isBloodThinning !== b.isBloodThinning) return a.isBloodThinning ? -1 : 1;
	return a.displayName.localeCompare(b.displayName);
}

export async function loadMedicines(db: Database, circleId: string) {
	const meds = await db.select().from(careMedication).where(eq(careMedication.circleId, circleId));
	const sources = await loadFactSources(
		db,
		circleId,
		meds.flatMap((med) => med.factIds)
	);
	const providerNames = new Map(
		(
			await db
				.select({ id: careProvider.id, name: careProvider.name })
				.from(careProvider)
				.where(eq(careProvider.circleId, circleId))
		).map((provider) => [provider.id, provider.name])
	);
	const prescriptions = await db
		.selectDistinct({
			id: careDocument.id,
			providerId: careDocument.providerId,
			date: careDocument.documentDate
		})
		.from(careDocument)
		.innerJoin(careFact, eq(careFact.documentId, careDocument.id))
		.where(
			and(
				eq(careDocument.circleId, circleId),
				eq(careFact.kind, 'medication'),
				ne(careFact.verification, 'rejected')
			)
		);
	const allDocs: PrescriptionDoc[] = prescriptions.map((doc) => ({
		...doc,
		providerName: (doc.providerId && providerNames.get(doc.providerId)) || null
	}));
	const docsById = new Map(allDocs.map((doc) => [doc.id, doc]));

	const viewOf = (med: (typeof meds)[number]) => {
		const medSources = med.factIds
			.map((id) => sources.get(id))
			.filter((source): source is FactSource => Boolean(source))
			.sort(byDocumentDateDesc);
		return { med, medSources };
	};
	// A medicine whose every linked fact was rejected is not shown.
	const visible = meds
		.map(viewOf)
		.filter(({ med, medSources }) => !med.factIds.length || medSources.length > 0);

	// Providers per generic, across rows (the pipeline may keep one row per prescriber).
	const providersByGeneric = new Map<string, Set<string>>();
	for (const { med, medSources } of visible) {
		const key = med.genericName.trim().toLowerCase();
		const set = providersByGeneric.get(key) ?? new Set<string>();
		for (const source of medSources) if (source.providerId) set.add(source.providerId);
		if (med.prescriberProviderId) set.add(med.prescriberProviderId);
		providersByGeneric.set(key, set);
	}

	return visible
		.map(({ med, medSources }) => {
			const listedIn = [...new Set(medSources.map((source) => source.documentId))].flatMap(
				(id) => docsById.get(id) ?? []
			);
			return {
				id: med.id,
				displayName: med.displayName,
				genericName: med.genericName,
				strength: med.strength,
				form: med.form,
				dose: med.dose,
				frequency: med.frequency,
				route: med.route,
				firstSeenDate: med.firstSeenDate,
				lastSeenDate: med.lastSeenDate,
				status: med.status,
				isBloodThinning: med.isBloodThinning,
				/** Verified only when every source fact was checked by a family member. */
				verified: medSources.length > 0 && medSources.every((source) => source.verified),
				sources: medSources,
				notes: medicationNotes(
					listedIn,
					allDocs,
					providersByGeneric.get(med.genericName.trim().toLowerCase())?.size ?? 0
				)
			};
		})
		.sort(compareMedicines);
}

export const medicationStatusInput = z.object({
	medicationId: z.string().uuid('Choose a medicine.'),
	status: z.enum(['taking', 'stopped'], { message: 'Choose taking or stopped.' })
});

/** The owner's answer to "Taking today?". The caller must have checked `medication.edit`. */
export async function setMedicationStatus(
	db: Database,
	access: CircleAccess,
	input: unknown,
	requestId?: string
) {
	const parsed = medicationStatusInput.safeParse(input);
	if (!parsed.success)
		throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
	const { medicationId, status } = parsed.data;
	const [row] = await db
		.update(careMedication)
		.set({ status, statusSetBy: access.userId })
		.where(and(eq(careMedication.id, medicationId), eq(careMedication.circleId, access.circleId)))
		.returning({ id: careMedication.id });
	if (!row) throw new AppError('NOT_FOUND', 'That medicine was not found.');
	await recordAuditEvent(db, {
		action: 'medication_status_set',
		actorId: access.userId,
		circleId: access.circleId,
		resourceType: 'care_medication',
		resourceId: row.id,
		requestId,
		metadata: { status }
	});
	return { id: row.id, status };
}
