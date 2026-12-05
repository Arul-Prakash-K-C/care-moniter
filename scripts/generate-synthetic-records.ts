import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { format, resolveConfig } from 'prettier';
import { seedFacts } from '../src/lib/types/care';
import { allSyntheticRecords, extractionOf, renderRecordPdf } from './synthetic/records';

// `npm run synthetic:generate`: writes the watermarked synthetic PDFs to synthetic/ and the
// expected extraction per document to scripts/seed-facts.json (MASTER_PROMPT section 13).

const outDir = path.resolve('synthetic');
await mkdir(outDir, { recursive: true });

const facts: Record<string, unknown> = {};
for (const record of allSyntheticRecords) {
	// Every quote must be text that is on its page, or the demo fallback would cite fiction.
	record.pages.forEach((page, index) => {
		for (const fact of page.facts ?? [])
			if (!page.lines.includes(fact.sourceQuote))
				throw new Error(`${record.key} page ${index + 1}: quote is not a line on the page`);
	});
	await writeFile(path.join(outDir, `${record.key}.pdf`), await renderRecordPdf(record));
	facts[`${record.key}.pdf`] = extractionOf(record);
}

const parsed = seedFacts.parse(facts);
const factsPath = path.resolve('scripts/seed-facts.json');
// Formatted like the rest of the repo so `npm run lint` stays green after regenerating.
const prettierOptions = { ...(await resolveConfig(factsPath)), parser: 'json' };
await writeFile(factsPath, await format(JSON.stringify(parsed), prettierOptions));
console.log(
	`Wrote ${allSyntheticRecords.length} synthetic PDFs to synthetic/ and scripts/seed-facts.json.`
);
