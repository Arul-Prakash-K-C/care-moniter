import type { EncounterCompleteness } from '$lib/server/db/schema/care';
import type { FactKind } from '$lib/types/care';

// MASTER_PROMPT section 7 step 9: per encounter, whether the records contain a diagnosis,
// medicines, advice and a follow-up. A missing item is a record gap, never a judgement.

export const completenessItems = ['diagnosis', 'medication', 'advice', 'follow_up'] as const;

const itemForKind: Partial<Record<FactKind, keyof EncounterCompleteness>> = {
	condition: 'diagnosis',
	medication: 'medication',
	advice: 'advice',
	follow_up: 'follow_up'
};

/** Completeness from the kinds of the encounter's facts (rejected facts already left out). */
export function computeCompleteness(kinds: Iterable<FactKind>): EncounterCompleteness {
	const result: EncounterCompleteness = {
		diagnosis: false,
		medication: false,
		advice: false,
		follow_up: false
	};
	for (const kind of kinds) {
		const item = itemForKind[kind];
		if (item) result[item] = true;
	}
	return result;
}

const gapWording: Record<keyof EncounterCompleteness, string> = {
	diagnosis: 'no diagnosis found',
	medication: 'no medicines found',
	advice: 'no advice found',
	follow_up: 'no follow-up advice found'
};

const encounterWording = { admission: 'admission', visit: 'visit', test: 'test' } as const;

/**
 * Gap lines such as "Hospital A admission, Mar 2025: no follow-up advice found". Test encounters
 * (lab reports, scans) are not expected to carry medicines or advice, so they have no gaps.
 */
export function encounterGaps(encounter: {
	kind: keyof typeof encounterWording;
	providerName: string | null;
	startDate: string | null;
	completeness: EncounterCompleteness | null;
}) {
	if (encounter.kind === 'test' || !encounter.completeness) return [];
	const when = encounter.startDate
		? new Date(`${encounter.startDate}T00:00:00Z`).toLocaleDateString('en-GB', {
				month: 'short',
				year: 'numeric',
				timeZone: 'UTC'
			})
		: 'date not recorded';
	const label = `${encounter.providerName ?? 'Unknown provider'} ${encounterWording[encounter.kind]}, ${when}`;
	return completenessItems
		.filter((item) => !encounter.completeness![item])
		.map((item) => `${label}: ${gapWording[item]}`);
}
