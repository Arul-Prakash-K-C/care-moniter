import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careDocument,
	careEncounter,
	careProvider,
	type EncounterCompleteness
} from '$lib/server/db/schema/care';

export const completenessKeys = ['diagnosis', 'medication', 'advice', 'follow_up'] as const;
export type GapKey = (typeof completenessKeys)[number];

/** The completeness items an encounter's documents do not contain (a record gap, not advice). */
export function encounterGaps(completeness: EncounterCompleteness | null): GapKey[] {
	if (!completeness) return [];
	return completenessKeys.filter((key) => completeness[key] === false);
}

type Provider = { id: string; name: string; kind: string } | null;
type TimelineDocument = {
	id: string;
	title: string;
	documentType: string;
	date: string | null;
	status: string;
	href: string;
};

export type TimelineItem =
	| ({ type: 'document'; provider: Provider; createdAt: Date } & TimelineDocument)
	| {
			type: 'encounter';
			id: string;
			kind: 'admission' | 'visit' | 'test';
			date: string | null;
			endDate: string | null;
			provider: Provider;
			documents: TimelineDocument[];
			gaps: GapKey[];
			createdAt: Date;
	  };

/** Newest first; undated items last; ties by the order they were added (newest first). */
export function compareTimelineItems(
	a: { date: string | null; createdAt: Date },
	b: { date: string | null; createdAt: Date }
) {
	if (a.date !== b.date) {
		if (!a.date) return 1;
		if (!b.date) return -1;
		return b.date.localeCompare(a.date);
	}
	return b.createdAt.getTime() - a.createdAt.getTime();
}

/** Encounters and documents by date; documents inside an encounter are listed under it. */
export async function loadTimeline(db: Database, circleId: string) {
	const providers = new Map(
		(
			await db
				.select({ id: careProvider.id, name: careProvider.name, kind: careProvider.kind })
				.from(careProvider)
				.where(eq(careProvider.circleId, circleId))
		).map((provider) => [provider.id, provider])
	);
	const documents = await db
		.select()
		.from(careDocument)
		.where(eq(careDocument.circleId, circleId));
	const encounters = await db
		.select()
		.from(careEncounter)
		.where(eq(careEncounter.circleId, circleId));

	const providerOf = (id: string | null) => (id && providers.get(id)) || null;
	const docView = (doc: (typeof documents)[number]): TimelineDocument => ({
		id: doc.id,
		title: doc.title,
		documentType: doc.documentType,
		date: doc.documentDate,
		status: doc.status,
		href: `/app/documents/${doc.id}`
	});
	const docsById = new Map(documents.map((doc) => [doc.id, doc]));
	const inEncounter = new Set<string>();

	const items: TimelineItem[] = encounters.map((encounter) => {
		// Only this circle's documents: the ids array is data, not authorisation.
		const docs = encounter.documentIds.flatMap((id) => {
			const doc = docsById.get(id);
			if (!doc) return [];
			inEncounter.add(id);
			return [docView(doc)];
		});
		const earliestDoc = docs
			.map((doc) => doc.date)
			.filter((date): date is string => Boolean(date))
			.sort()[0];
		return {
			type: 'encounter',
			id: encounter.id,
			kind: encounter.kind,
			date: encounter.startDate ?? earliestDoc ?? null,
			endDate: encounter.endDate,
			provider: providerOf(encounter.providerId),
			documents: docs.sort(compareByDateDesc),
			gaps: encounterGaps(encounter.completeness),
			createdAt: encounter.createdAt
		};
	});
	for (const doc of documents)
		if (!inEncounter.has(doc.id))
			items.push({
				type: 'document',
				...docView(doc),
				provider: providerOf(doc.providerId),
				createdAt: doc.createdAt
			});
	items.sort(compareTimelineItems);

	// Groups by provider, the provider with the most recent item first; no provider last.
	const groups = new Map<string, { provider: Provider; items: TimelineItem[] }>();
	for (const item of items) {
		const key = item.provider?.id ?? '';
		if (!groups.has(key)) groups.set(key, { provider: item.provider, items: [] });
		groups.get(key)!.items.push(item);
	}
	const byProvider = [...groups.values()].sort(
		(a, b) => Number(!a.provider) - Number(!b.provider)
	);

	const gaps = items.flatMap((item) =>
		item.type === 'encounter'
			? item.gaps.map((gap) => ({
					encounterId: item.id,
					kind: item.kind,
					date: item.date,
					providerName: item.provider?.name ?? null,
					gap
				}))
			: []
	);
	return { items, byProvider, gaps };
}

function compareByDateDesc(a: { date: string | null }, b: { date: string | null }) {
	return (b.date ?? '').localeCompare(a.date ?? '');
}
