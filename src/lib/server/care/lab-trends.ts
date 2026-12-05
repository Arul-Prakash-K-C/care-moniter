/**
 * Deterministic lab trends, adapted from SymphoCare's document-comparison-trends.ts. The trend
 * only says which way the printed numbers moved; it never says whether a value is good, bad,
 * high or low. Values stay exactly as printed.
 */

export type TrendDirection = 'increased' | 'decreased' | 'stable' | 'not_comparable' | 'single';

export type TrendInput = { value: string; unit: string | null; sampleDate: string | null };

export type LabTrend = {
	direction: TrendDirection;
	/** Latest minus earliest, in `unit`. */
	change: number | null;
	percentageChange: number | null;
	unit: string | null;
	/** Numeric points in date order, for the sparkline. */
	points: Array<{ date: string; value: number }>;
};

/** Relative change at or below this is reported as stable (same as SymphoCare). */
export const stableTolerance = 0.02;

/** Canonical spelling of a unit so "mg/dL", "mg / dl" and "MG/DL" compare equal. */
export function canonicalUnit(unit: string | null | undefined) {
	if (!unit) return '';
	return unit
		.toLowerCase()
		.replace(/\s+/g, '')
		.replace(/[µμ]/g, 'u')
		.replace(/mcg/g, 'ug')
		.replace(/litre|liter/g, 'l');
}

/** A plain printed number ("7.4", "1,200"); anything else ("<5", "Positive", "7.4 H") is null. */
export function parsePrintedNumber(value: string) {
	const text = value.trim().replace(/,/g, '');
	if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
	return Number(text);
}

const round = (value: number, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * Earliest vs latest numeric value with a sample date. Every value must be a plain number in the
 * same unit as printed, or the trend is not_comparable.
 */
// shortcut: no unit conversion (SymphoCare's convertUnit), so mixed units are not_comparable; port convertUnit if labs start printing the same test in different units.
export function calculateLabTrend(results: ReadonlyArray<TrendInput>): LabTrend {
	const dated = results
		.filter((result): result is TrendInput & { sampleDate: string } => Boolean(result.sampleDate))
		.sort((a, b) => a.sampleDate.localeCompare(b.sampleDate));
	const none = (direction: TrendDirection, points: LabTrend['points'] = []): LabTrend => ({
		direction,
		change: null,
		percentageChange: null,
		unit: null,
		points
	});
	if (dated.length < 2) return none(results.length < 2 ? 'single' : 'not_comparable');

	const unit = canonicalUnit(dated[0].unit);
	const points: LabTrend['points'] = [];
	for (const result of dated) {
		const value = parsePrintedNumber(result.value);
		if (value === null || canonicalUnit(result.unit) !== unit) return none('not_comparable');
		points.push({ date: result.sampleDate, value });
	}
	const earliest = points[0].value;
	const change = points[points.length - 1].value - earliest;
	const direction: TrendDirection =
		Math.abs(change) <= Math.abs(earliest) * stableTolerance
			? 'stable'
			: change > 0
				? 'increased'
				: 'decreased';
	return {
		direction,
		change: round(change),
		percentageChange: earliest === 0 ? null : round((change / Math.abs(earliest)) * 100, 2),
		unit: dated[0].unit,
		points
	};
}
