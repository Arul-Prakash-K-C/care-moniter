import { describe, expect, it } from 'vitest';
import {
	genericName,
	isBloodThinning,
	medicineDisplayName,
	normaliseTestName,
	sameProvider,
	toIsoDate
} from '$lib/server/care/normalise';
import { computeCompleteness, encounterGaps } from '$lib/server/care/completeness';
import { needsReview } from '$lib/server/care/extraction-mapper';
import {
	GeminiDocumentIntelligenceProvider,
	toCareExtraction
} from '$lib/server/document-intelligence/gemini';

describe('normalise', () => {
	it('maps brands and written names to a generic', () => {
		expect(genericName('Tab. Clopilet 75')).toBe('clopidogrel');
		expect(genericName('Telma 40 mg')).toBe('telmisartan');
		expect(genericName('Tab Metformin 500mg')).toBe('metformin');
		expect(genericName('Cap. Unknownex 10 mg')).toBe('unknownex');
		expect(medicineDisplayName('Tab. Clopilet 75')).toBe('Clopilet 75');
	});

	it('flags the fixed blood-thinning list only', () => {
		expect(isBloodThinning('clopidogrel')).toBe(true);
		expect(isBloodThinning('Warfarin')).toBe(true);
		expect(isBloodThinning('metformin')).toBe(false);
	});

	it('matches test aliases and keeps unknown tests as written', () => {
		expect(normaliseTestName('Glycated Haemoglobin')).toBe('HbA1c');
		expect(normaliseTestName('HbA1c (Glycated Haemoglobin)')).toBe('HbA1c');
		expect(normaliseTestName('S. Creatinine')).toBe('Creatinine');
		expect(normaliseTestName('Ferritin')).toBe('ferritin');
	});

	it('turns printed dates into ISO dates, day first', () => {
		expect(toIsoDate('2025-03-14')).toBe('2025-03-14');
		expect(toIsoDate('03/04/2025')).toBe('2025-04-03');
		expect(toIsoDate('14-03-25')).toBe('2025-03-14');
		expect(toIsoDate('2 Oct 2026')).toBe('2026-10-02');
		expect(toIsoDate('October 2, 2026')).toBe('2026-10-02');
		expect(toIsoDate('31/02/2025')).toBeNull();
		expect(toIsoDate('Mar 2025')).toBeNull();
		expect(toIsoDate(null)).toBeNull();
	});

	it('matches provider names loosely', () => {
		expect(sameProvider('Hospital A', 'HOSPITAL A, Coimbatore')).toBe(true);
		expect(sameProvider('GP Clinic B Pvt. Ltd.', 'gp clinic b')).toBe(true);
		expect(sameProvider('Hospital A', 'Hospital B')).toBe(false);
	});
});

describe('completeness', () => {
	it('records which items an encounter has', () => {
		expect(computeCompleteness(['condition', 'medication', 'lab_result'])).toEqual({
			diagnosis: true,
			medication: true,
			advice: false,
			follow_up: false
		});
	});

	it('writes gaps for admissions and visits, not tests', () => {
		const completeness = computeCompleteness(['condition', 'medication', 'advice']);
		expect(
			encounterGaps({
				kind: 'admission',
				providerName: 'Hospital A',
				startDate: '2025-03-08',
				completeness
			})
		).toEqual(['Hospital A admission, Mar 2025: no follow-up advice found']);
		expect(
			encounterGaps({
				kind: 'test',
				providerName: 'Lab D',
				startDate: '2025-03-08',
				completeness: null
			})
		).toEqual([]);
	});
});

describe('review rule', () => {
	it('queues low confidence, unreadable, medicines and allergies', () => {
		expect(needsReview({ kind: 'condition', confidence: 0.9 })).toBe(false);
		expect(needsReview({ kind: 'condition', confidence: 0.79 })).toBe(true);
		expect(needsReview({ kind: 'medication', confidence: 0.99 })).toBe(true);
		expect(needsReview({ kind: 'allergy', confidence: 0.99 })).toBe(true);
		expect(needsReview({ kind: 'unreadable', confidence: 1 })).toBe(true);
	});
});

describe('Gemini extractCareFacts', () => {
	const modelOutput = {
		documentType: 'prescription',
		documentDate: '14/08/2026',
		providerName: 'GP Clinic B (synthetic)',
		providerKind: 'clinic',
		language: 'en',
		facts: [
			{
				kind: 'medication',
				page: 1,
				sourceQuote: 'Tab. Amaryl 1 mg OD',
				confidence: 0.9,
				value: { name_as_written: 'Tab. Amaryl', strength: '1 mg', frequency: 'OD', text: null }
			},
			{ kind: 'unreadable', page: 1, sourceQuote: '', confidence: 0.2, value: {} },
			{ kind: 'follow_up', page: 1, sourceQuote: 'Review 1 month', confidence: 0.9, value: {} },
			{ kind: 'diagnosis_guess', page: 1, sourceQuote: 'x', confidence: 0.9, value: {} }
		]
	};

	it('keeps each kind’s fields, converts dates and drops invalid facts', () => {
		const extraction = toCareExtraction(modelOutput);
		expect(extraction?.documentDate).toBe('2026-08-14');
		expect(extraction?.facts.map((fact) => fact.kind)).toEqual(['medication', 'unreadable']);
		expect(extraction?.facts[0].value).toEqual({
			name_as_written: 'Tab. Amaryl',
			strength: '1 mg',
			frequency: 'OD'
		});
		expect(toCareExtraction({ facts: 'nope' })).toBeUndefined();
	});

	it('sends page text with a JSON schema and validates the reply (no network)', async () => {
		const calls: Array<{ url: string; body: string }> = [];
		const fetchImpl = (async (url: string, init: RequestInit) => {
			calls.push({ url, body: String(init.body) });
			return new Response(
				JSON.stringify({
					candidates: [{ content: { parts: [{ text: JSON.stringify(modelOutput) }] } }]
				}),
				{ status: 200 }
			);
		}) as unknown as typeof fetch;
		const provider = new GeminiDocumentIntelligenceProvider({ apiKey: 'test-key', fetchImpl });
		const input = {
			object: { bucket: 'local', key: 'k' },
			mimeType: 'image/png',
			fileSize: 10,
			documentType: 'other',
			readObject: async () => ({ ok: true as const, value: new Uint8Array([1]) })
		};
		const result = await provider.extractCareFacts(input, '--- Page 1 ---\nTab. Amaryl 1 mg OD');
		expect(result.ok && result.value.facts).toHaveLength(2);
		expect(calls).toHaveLength(1);
		const body = JSON.parse(calls[0].body);
		expect(body.generationConfig.responseMimeType).toBe('application/json');
		expect(body.contents[0].parts).toHaveLength(1);
		expect(body.contents[0].parts[0].text).toContain('Never infer, never diagnose');
	});

	it('reports malformed output as invalid_structured_output', async () => {
		const fetchImpl = (async () =>
			new Response(
				JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }),
				{
					status: 200
				}
			)) as unknown as typeof fetch;
		const provider = new GeminiDocumentIntelligenceProvider({ apiKey: 'k', fetchImpl });
		const result = await provider.extractCareFacts(
			{
				object: { bucket: 'local', key: 'k' },
				mimeType: 'image/png',
				fileSize: 10,
				documentType: 'other',
				readObject: async () => ({ ok: true as const, value: new Uint8Array([1]) })
			},
			'some text'
		);
		expect(result).toEqual({ ok: false, code: 'invalid_structured_output', retryable: false });
	});
});
