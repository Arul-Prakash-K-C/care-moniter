import { expect, it } from 'vitest';
import { loadSimulatedAbdmBundle } from '$lib/server/care/documents';
import { findSeedEntry, loadSeedFacts } from '$lib/server/care/processing';
import { allSyntheticRecords, extractionOf } from '../../scripts/synthetic/records';

// The committed demo data (scripts/) must load through the same validators the app uses.

it('scripts/simulated-abdm-bundle.json passes the simulated ABDM schema', async () => {
	const bundle = await loadSimulatedAbdmBundle();
	expect(bundle?.documents.length).toBeGreaterThan(0);
});

it('scripts/seed-facts.json is valid, current, and matches every synthetic record by title', async () => {
	const seed = await loadSeedFacts();
	expect(seed).not.toBeNull();
	expect(Object.keys(seed!)).toHaveLength(allSyntheticRecords.length);
	for (const record of allSyntheticRecords) {
		// Run `npm run synthetic:generate` if this fails after editing scripts/synthetic/records.ts.
		expect(findSeedEntry(seed, record.key)).toEqual(extractionOf(record));
		for (const fact of extractionOf(record).facts)
			expect(fact.page).toBeLessThanOrEqual(record.pages.length);
	}
});
