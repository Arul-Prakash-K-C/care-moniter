import { and, eq, isNull, ne, or } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careDocument, careFact, careLabResult, careProvider } from '$lib/server/db/schema/care';
import { isVerified, sourceHref } from './home';
import { calculateLabTrend } from './lab-trends';

/** Lab results grouped by test, values and flags exactly as printed, oldest to newest. */
export async function loadLabs(db: Database, circleId: string) {
	const rows = await db
		.select({
			id: careLabResult.id,
			testName: careLabResult.testName,
			normalisedTest: careLabResult.normalisedTest,
			value: careLabResult.value,
			unit: careLabResult.unit,
			referenceRangeText: careLabResult.referenceRangeText,
			flagAsPrinted: careLabResult.flagAsPrinted,
			sampleDate: careLabResult.sampleDate,
			factId: careFact.id,
			documentId: careFact.documentId,
			pageNo: careFact.pageNo,
			verification: careFact.verification,
			documentTitle: careDocument.title,
			providerName: careProvider.name
		})
		.from(careLabResult)
		// The fact must be this circle's too: ids are data, not authorisation.
		.leftJoin(careFact, and(eq(careFact.id, careLabResult.factId), eq(careFact.circleId, circleId)))
		.leftJoin(careDocument, eq(careDocument.id, careFact.documentId))
		.leftJoin(careProvider, eq(careProvider.id, careDocument.providerId))
		.where(
			and(
				eq(careLabResult.circleId, circleId),
				or(isNull(careFact.id), ne(careFact.verification, 'rejected'))
			)
		);

	const groups = new Map<string, typeof rows>();
	for (const row of rows) {
		const list = groups.get(row.normalisedTest) ?? [];
		list.push(row);
		groups.set(row.normalisedTest, list);
	}

	return [...groups.entries()]
		.map(([normalisedTest, list]) => {
			const results = list
				.sort((a, b) => (a.sampleDate ?? '').localeCompare(b.sampleDate ?? ''))
				.map((row) => ({
					id: row.id,
					testName: row.testName,
					value: row.value,
					unit: row.unit,
					referenceRangeText: row.referenceRangeText,
					flagAsPrinted: row.flagAsPrinted,
					sampleDate: row.sampleDate,
					verified: row.verification ? isVerified(row.verification) : false,
					source:
						row.documentId && row.pageNo
							? {
									href: sourceHref(row.documentId, row.pageNo),
									documentTitle: row.documentTitle ?? '',
									providerName: row.providerName
								}
							: null
				}));
			return {
				normalisedTest,
				testName: results.at(-1)!.testName,
				results,
				trend: calculateLabTrend(results)
			};
		})
		.sort((a, b) => a.testName.localeCompare(b.testName));
}
