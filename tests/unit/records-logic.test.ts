import { describe, expect, it } from 'vitest';
import { allergyStatus } from '$lib/server/care/conditions';
import { calculateLabTrend, canonicalUnit, parsePrintedNumber } from '$lib/server/care/lab-trends';
import {
	compareMedicines,
	medicationNotes,
	type PrescriptionDoc
} from '$lib/server/care/medications';
import { durationSeconds, summariseRuns } from '$lib/server/care/metrics';
import { compareTimelineItems, encounterGaps } from '$lib/server/care/timeline';

describe('lab trends', () => {
	const r = (value: string, sampleDate: string | null, unit: string | null = '%') => ({
		value,
		unit,
		sampleDate
	});

	it('compares earliest and latest by sample date, whatever the input order', () => {
		const trend = calculateLabTrend([
			r('7.4', '2026-10-02'),
			r('6.8', '2025-04-10'),
			r('7.1', '2026-01-15')
		]);
		expect(trend).toMatchObject({ direction: 'increased', change: 0.6, unit: '%' });
		expect(trend.percentageChange).toBeCloseTo(8.82, 2);
		expect(trend.points.map((p) => p.value)).toEqual([6.8, 7.1, 7.4]);
	});

	it('reports a fall, and a change within 2% as stable', () => {
		expect(calculateLabTrend([r('8', '2025-01-01'), r('7', '2025-06-01')]).direction).toBe(
			'decreased'
		);
		expect(calculateLabTrend([r('100', '2025-01-01'), r('101.5', '2025-06-01')]).direction).toBe(
			'stable'
		);
	});

	it('is not comparable for mixed units, non-numeric values or undated results', () => {
		expect(
			calculateLabTrend([r('1.1', '2025-01-01', 'mg/dL'), r('97', '2025-06-01', 'umol/L')])
				.direction
		).toBe('not_comparable');
		expect(calculateLabTrend([r('<5', '2025-01-01'), r('6', '2025-06-01')]).direction).toBe(
			'not_comparable'
		);
		expect(calculateLabTrend([r('5', null), r('6', '2025-06-01')]).direction).toBe(
			'not_comparable'
		);
	});

	it('a single result has no trend', () => {
		expect(calculateLabTrend([r('7.4', '2026-10-02')]).direction).toBe('single');
	});

	it('treats unit spellings as equal and parses only plain printed numbers', () => {
		expect(canonicalUnit('mg / dL')).toBe(canonicalUnit('MG/DL'));
		expect(canonicalUnit('µmol/L')).toBe('umol/l');
		expect(parsePrintedNumber('1,200')).toBe(1200);
		expect(parsePrintedNumber('7.4 H')).toBeNull();
		expect(parsePrintedNumber('Positive')).toBeNull();
	});
});

describe('medication notes', () => {
	const doc = (id: string, providerId: string | null, date: string | null): PrescriptionDoc => ({
		id,
		providerId,
		providerName: providerId ? `Provider ${providerId}` : null,
		date
	});
	const neuro = doc('n1', 'C', '2025-06-12');
	const gpOld = doc('g1', 'B', '2025-04-01');
	const gpNew = doc('g2', 'B', '2026-08-14');

	it('says "on latest" and "not on the newer prescription" as record facts', () => {
		const notes = medicationNotes([neuro], [neuro, gpOld, gpNew], 1);
		expect(notes).toEqual([
			{
				kind: 'not_on_newer',
				providerName: 'Provider B',
				date: '2026-08-14',
				href: '/app/documents/g2?page=1'
			},
			{
				kind: 'on_latest',
				providerName: 'Provider C',
				date: '2025-06-12',
				href: '/app/documents/n1?page=1'
			}
		]);
	});

	it('says nothing about a provider whose latest prescription is older than the last listing', () => {
		const notes = medicationNotes([gpNew], [neuro, gpOld, gpNew], 1);
		expect(notes).toEqual([
			expect.objectContaining({ kind: 'on_latest', providerName: 'Provider B' })
		]);
	});

	it('prefers the listing document when a provider has two prescriptions on the same day', () => {
		const sameDay = doc('g3', 'B', '2026-08-14');
		const notes = medicationNotes([sameDay], [gpNew, sameDay], 1);
		expect(notes).toEqual([
			expect.objectContaining({ kind: 'on_latest', href: '/app/documents/g3?page=1' })
		]);
	});

	it('skips documents without a provider, and flags two or more providers', () => {
		const loose = doc('x', null, '2027-01-01');
		const notes = medicationNotes([neuro], [neuro, loose], 2);
		expect(notes).toEqual([
			expect.objectContaining({ kind: 'on_latest' }),
			{ kind: 'listed_by_providers', count: 2 }
		]);
	});

	it('lists blood-thinning medicines first, then by name', () => {
		const meds = [
			{ isBloodThinning: false, displayName: 'Atorvastatin' },
			{ isBloodThinning: true, displayName: 'Warfarin' },
			{ isBloodThinning: true, displayName: 'Clopidogrel' }
		].sort(compareMedicines);
		expect(meds.map((m) => m.displayName)).toEqual(['Clopidogrel', 'Warfarin', 'Atorvastatin']);
	});
});

describe('allergy status', () => {
	it('listed wins over a confirmation; confirmation only counts with no allergies', () => {
		expect(allergyStatus(1, new Date())).toBe('listed');
		expect(allergyStatus(0, new Date())).toBe('none_confirmed');
		expect(allergyStatus(0, null)).toBe('none_recorded');
	});
});

describe('timeline ordering and gaps', () => {
	it('sorts newest first, undated last, ties by newest added', () => {
		const at = (ms: number) => new Date(ms);
		const items = [
			{ id: 'undated', date: null, createdAt: at(5) },
			{ id: 'old', date: '2025-01-01', createdAt: at(1) },
			{ id: 'new-a', date: '2026-01-01', createdAt: at(2) },
			{ id: 'new-b', date: '2026-01-01', createdAt: at(3) }
		].sort(compareTimelineItems);
		expect(items.map((i) => i.id)).toEqual(['new-b', 'new-a', 'old', 'undated']);
	});

	it('lists the missing completeness items only', () => {
		expect(
			encounterGaps({ diagnosis: true, medication: false, advice: true, follow_up: false })
		).toEqual(['medication', 'follow_up']);
		expect(encounterGaps(null)).toEqual([]);
	});
});

describe('metrics timers', () => {
	const start = new Date('2026-12-05T10:00:00Z');

	it('measures whole seconds, null while running', () => {
		expect(durationSeconds(start, new Date('2026-12-05T10:02:30.4Z'))).toBe(150);
		expect(durationSeconds(start, null)).toBeNull();
	});

	it('averages finished runs per task and mode', () => {
		const run = (mode: 'paper' | 'app', seconds: number | null, facts: number) => ({
			task: 'find_five_facts' as const,
			mode,
			startedAt: start,
			endedAt: seconds === null ? null : new Date(start.getTime() + seconds * 1000),
			factsFound: facts,
			questionsAsked: 1,
			effortRating: 2
		});
		const summary = summariseRuns([
			run('paper', 600, 3),
			run('paper', 300, 4),
			run('app', 60, 5),
			run('app', null, 0)
		]);
		const paper = summary.find((s) => s.task === 'find_five_facts' && s.mode === 'paper');
		const app = summary.find((s) => s.task === 'find_five_facts' && s.mode === 'app');
		expect(paper).toMatchObject({ runs: 2, averageSeconds: 450, averageFactsFound: 3.5 });
		expect(app).toMatchObject({ runs: 1, averageSeconds: 60, averageFactsFound: 5 });
		expect(summary.find((s) => s.task === 'build_brief')?.runs).toBe(0);
		expect(summary).toHaveLength(4);
	});
});
