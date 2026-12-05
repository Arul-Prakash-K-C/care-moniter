import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { CareExtraction, ExtractedFact } from '../../src/lib/types/care';

// The synthetic dataset (MASTER_PROMPT section 13): patient S. Raman, 64, male, Coimbatore.
// One source of truth for the PDFs (scripts/generate-synthetic-records.ts) and the expected
// extraction (scripts/seed-facts.json), so every sourceQuote is text that is really on its page.
// Everything here is invented. No real person, provider or record.

export const WATERMARK = 'SYNTHETIC — NOT A REAL RECORD';

export const PATIENT = {
	displayName: 'S. Raman',
	dateOfBirth: '1962-04-10',
	sex: 'male' as const,
	preferredLanguage: 'ta' as const,
	bloodGroup: 'B+' as const
};

type Style = 'typed' | 'handwritten';
type Page = {
	lines: string[];
	/** Index of a line drawn half-legible with a smudge over it (the unreadable medicine). */
	smudge?: number;
	facts?: Omit<ExtractedFact, 'page'>[];
};
type Provider = { name: string; kind: NonNullable<CareExtraction['providerKind']> };

export type SyntheticRecord = {
	/** File name without extension; also the document title the seed uses. */
	key: string;
	heading: string;
	provider: Provider;
	documentType: CareExtraction['documentType'];
	documentDate: string;
	language?: string;
	style?: Style;
	pages: Page[];
};

const hospitalA: Provider = { name: 'Hospital A (synthetic)', kind: 'hospital' };
const gpB: Provider = { name: 'GP Clinic B (synthetic)', kind: 'clinic' };
const neuroC: Provider = { name: 'Neurologist C (synthetic)', kind: 'clinic' };
const labD: Provider = { name: 'Lab D (synthetic)', kind: 'lab' };
const pharmacy: Provider = { name: 'Pharmacy P (synthetic)', kind: 'pharmacy' };
const physio: Provider = { name: 'Physiotherapy F (synthetic)', kind: 'clinic' };

// --- fact helpers: the quote is always one of the page's lines --------------------------------

const med = (
	quote: string,
	name: string,
	strength: string,
	frequency: string,
	confidence = 0.92,
	instructions?: string
): Omit<ExtractedFact, 'page'> => ({
	kind: 'medication',
	sourceQuote: quote,
	confidence,
	value: {
		name_as_written: name,
		strength,
		frequency,
		...(instructions ? { instructions } : {})
	}
});
const condition = (
	quote: string,
	text: string,
	confidence = 0.93
): Omit<ExtractedFact, 'page'> => ({
	kind: 'condition',
	sourceQuote: quote,
	confidence,
	value: { text_as_written: text }
});
const advice = (quote: string, confidence = 0.9): Omit<ExtractedFact, 'page'> => ({
	kind: 'advice',
	sourceQuote: quote,
	confidence,
	value: { text: quote }
});
const followUp = (quote: string, date: string | null): Omit<ExtractedFact, 'page'> => ({
	kind: 'follow_up',
	sourceQuote: quote,
	confidence: 0.9,
	value: { text: quote, date }
});
const lab = (
	quote: string,
	test: string,
	value: string,
	unit: string,
	range: string,
	sampleDate: string,
	flag?: string
): Omit<ExtractedFact, 'page'> => ({
	kind: 'lab_result',
	sourceQuote: quote,
	confidence: 0.95,
	value: {
		test_as_written: test,
		value,
		unit,
		reference_range_as_printed: range,
		sample_date: sampleDate,
		...(flag ? { flag_as_printed: flag } : {})
	}
});

// --- GP prescriptions -------------------------------------------------------------------------

const gpBase = [
	['Tab. Clopilet 75 mg 1-0-0', 'Tab. Clopilet', '75 mg', '1-0-0'],
	['Tab. Atorva 20 mg 0-0-1', 'Tab. Atorva', '20 mg', '0-0-1'],
	['Tab. Glycomet 500 mg 1-0-1', 'Tab. Glycomet', '500 mg', '1-0-1'],
	['Tab. Telma 40 mg 1-0-0', 'Tab. Telma', '40 mg', '1-0-0']
] as const;
const glimepiride = ['Tab. Amaryl 1 mg 1-0-0', 'Tab. Amaryl', '1 mg', '1-0-0'] as const;

function prescription(
	date: string,
	review: string,
	extra: readonly (typeof glimepiride)[] = [],
	smudgeTelma = false
): SyntheticRecord {
	const rows = [...gpBase, ...extra];
	const lines = ['Rx', ...rows.map((row) => row[0]), review, 'Dr. B. Selvi (synthetic), MBBS'];
	const facts = rows.map((row, index) =>
		smudgeTelma && index === 3 ? null : med(row[0], row[1], row[2], row[3], 0.84)
	);
	const page: Page = {
		lines,
		facts: [...facts.filter((fact) => fact !== null), followUp(review, null)]
	};
	if (smudgeTelma) {
		// Only "Tab. Te" survives the smudge: the extractor must say unreadable, never guess.
		lines[4] = 'Tab. Te';
		page.smudge = 4;
		page.facts!.push({
			kind: 'unreadable',
			sourceQuote: 'Tab. Te',
			confidence: 0.2,
			value: { unreadable: true }
		});
	}
	return {
		key: `gp-clinic-b-prescription-${date.slice(0, 7)}`,
		heading: 'Prescription',
		provider: gpB,
		documentType: 'prescription',
		documentDate: date,
		style: 'handwritten',
		pages: [page]
	};
}

// --- lab reports ------------------------------------------------------------------------------

const hba1c = (value: string, date: string) =>
	lab(`HbA1c: ${value} % (4.0 - 5.6) H`, 'HbA1c', value, '%', '4.0 - 5.6', date, 'H');

function labReport(date: string, facts: Omit<ExtractedFact, 'page'>[]): SyntheticRecord {
	return {
		key: `lab-d-report-${date.slice(0, 7)}`,
		heading: 'Laboratory report',
		provider: labD,
		documentType: 'lab_report',
		documentDate: date,
		pages: [
			{
				lines: [
					`Sample collected: ${dmy(date)}`,
					'Test: Result (Reference range as printed) Flag',
					...facts.map((fact) => fact.sourceQuote),
					'Values are as printed by the lab. Reference ranges vary by lab.'
				],
				facts
			}
		]
	};
}

function pharmacyBill(date: string, items: string[]): SyntheticRecord {
	return {
		key: `pharmacy-bill-${date.slice(0, 7)}`,
		heading: 'Cash bill',
		provider: pharmacy,
		documentType: 'bill',
		documentDate: date,
		pages: [{ lines: ['Item  Qty  Amount (Rs)', ...items, 'Thank you. Get well soon.'] }]
	};
}

export function dmy(iso: string) {
	const [y, m, d] = iso.split('-');
	return `${d}/${m}/${y}`;
}

export const syntheticRecords: SyntheticRecord[] = [
	{
		key: 'hospital-a-discharge-summary-2025-03',
		heading: 'Discharge summary',
		provider: hospitalA,
		documentType: 'discharge_summary',
		documentDate: '2025-03-14',
		pages: [
			{
				lines: [
					'Admitted: 08/03/2025   Discharged: 14/03/2025',
					'Diagnosis: Acute ischaemic stroke, left-sided weakness',
					'Known type 2 diabetes mellitus',
					'Known hypertension',
					'Course: late presentation, thrombolysis not given.',
					'Improved with physiotherapy during the stay.'
				],
				facts: [
					{
						kind: 'admission',
						sourceQuote: 'Admitted: 08/03/2025   Discharged: 14/03/2025',
						confidence: 0.95,
						value: {
							admit_date: '2025-03-08',
							discharge_date: '2025-03-14',
							reason_as_written: 'Acute ischaemic stroke'
						}
					},
					condition(
						'Diagnosis: Acute ischaemic stroke, left-sided weakness',
						'Acute ischaemic stroke, left-sided weakness'
					),
					condition('Known type 2 diabetes mellitus', 'Type 2 diabetes mellitus'),
					condition('Known hypertension', 'Hypertension')
				]
			},
			{
				lines: [
					'DISCHARGE MEDICINES',
					'1. Tab. Clopidogrel 75 mg OD after breakfast',
					'2. Tab. Atorvastatin 20 mg HS',
					'3. Tab. Metformin 500 mg BD after food',
					'4. Tab. Telmisartan 40 mg OD'
				],
				facts: [
					med(
						'1. Tab. Clopidogrel 75 mg OD after breakfast',
						'Tab. Clopidogrel',
						'75 mg',
						'OD',
						0.95,
						'after breakfast'
					),
					med('2. Tab. Atorvastatin 20 mg HS', 'Tab. Atorvastatin', '20 mg', 'HS', 0.95),
					med(
						'3. Tab. Metformin 500 mg BD after food',
						'Tab. Metformin',
						'500 mg',
						'BD',
						0.95,
						'after food'
					),
					med('4. Tab. Telmisartan 40 mg OD', 'Tab. Telmisartan', '40 mg', 'OD', 0.95)
				]
			},
			{
				lines: [
					'ADVICE',
					'Walk with support. Continue physiotherapy daily.',
					'Low salt, diabetic diet.',
					'FOLLOW-UP',
					'Review with neurologist in 4 weeks (11/04/2025).',
					'Dr. A. Kumar (synthetic), Consultant Neurologist'
				],
				facts: [
					advice('Walk with support. Continue physiotherapy daily.'),
					advice('Low salt, diabetic diet.'),
					followUp('Review with neurologist in 4 weeks (11/04/2025).', '2025-04-11')
				]
			}
		]
	},
	{
		key: 'hospital-a-ct-brain-2025-03',
		heading: 'CT brain (plain)',
		provider: hospitalA,
		documentType: 'imaging_report',
		documentDate: '2025-03-08',
		pages: [
			{
				lines: [
					'Study: CT brain (plain), 08/03/2025',
					'Findings: Acute infarct in the right middle cerebral artery territory.',
					'No haemorrhage. No mass effect.',
					'Impression: Acute right MCA territory infarct.'
				],
				facts: [
					{
						kind: 'procedure',
						sourceQuote: 'Study: CT brain (plain), 08/03/2025',
						confidence: 0.95,
						value: { text_as_written: 'CT brain (plain)', date: '2025-03-08' }
					},
					condition(
						'Impression: Acute right MCA territory infarct.',
						'Acute right MCA territory infarct',
						0.9
					)
				]
			}
		]
	},
	prescription('2025-04-20', 'Review after 3 months'),
	prescription('2025-07-22', 'Review after 3 months'),
	prescription('2025-10-18', 'Review after 3 months'),
	prescription('2026-01-24', 'Review after 3 months', [], true),
	prescription('2026-04-25', 'Review after 4 months', [glimepiride]),
	prescription('2026-08-20', 'Review after 4 months', [glimepiride]),
	{
		key: 'neurologist-c-consultation-2025-06',
		heading: 'Consultation note',
		provider: neuroC,
		documentType: 'consultation_note',
		documentDate: '2025-06-12',
		pages: [
			{
				lines: [
					'Post-stroke review at 3 months.',
					'Left-sided weakness improving. Walks with a stick.',
					'Continue Clopidogrel 75 mg OD.',
					'Continue Atorvastatin 20 mg HS.',
					'Follow-up: 6 months (12/12/2025).'
				],
				facts: [
					condition(
						'Left-sided weakness improving. Walks with a stick.',
						'Left-sided weakness, improving'
					),
					med('Continue Clopidogrel 75 mg OD.', 'Clopidogrel', '75 mg', 'OD'),
					med('Continue Atorvastatin 20 mg HS.', 'Atorvastatin', '20 mg', 'HS'),
					followUp('Follow-up: 6 months (12/12/2025).', '2025-12-12')
				]
			}
		]
	},
	{
		key: 'neurologist-c-consultation-2025-12',
		heading: 'Consultation note',
		provider: neuroC,
		documentType: 'consultation_note',
		documentDate: '2025-12-12',
		pages: [
			{
				lines: [
					'Review at 9 months. No new events.',
					'Allergy: sulfa drugs (rash)',
					'Continue Clopidogrel 75 mg OD.',
					'Follow-up: 6 months (12/06/2026).'
				],
				facts: [
					{
						kind: 'allergy',
						sourceQuote: 'Allergy: sulfa drugs (rash)',
						confidence: 0.95,
						value: { substance_as_written: 'Sulfa drugs', reaction_as_written: 'Rash' }
					},
					med('Continue Clopidogrel 75 mg OD.', 'Clopidogrel', '75 mg', 'OD'),
					followUp('Follow-up: 6 months (12/06/2026).', '2026-06-12')
				]
			}
		]
	},
	{
		// No follow-up line on purpose: the completeness gap the brief shows.
		key: 'neurologist-c-consultation-2026-06',
		heading: 'Consultation note',
		provider: neuroC,
		documentType: 'consultation_note',
		documentDate: '2026-06-15',
		pages: [
			{
				lines: [
					'Review at 15 months. Stable. No new events.',
					'Walks with a stick. Needs help on stairs.',
					'Continue same medicines.'
				],
				facts: [
					advice('Walks with a stick. Needs help on stairs.'),
					advice('Continue same medicines.')
				]
			}
		]
	},
	labReport('2025-09-10', [
		hba1c('7.9', '2025-09-10'),
		lab(
			'Haemoglobin: 13.2 g/dL (13.0 - 17.0)',
			'Haemoglobin',
			'13.2',
			'g/dL',
			'13.0 - 17.0',
			'2025-09-10'
		),
		lab(
			'Total WBC: 7800 /cumm (4000 - 11000)',
			'Total WBC',
			'7800',
			'/cumm',
			'4000 - 11000',
			'2025-09-10'
		),
		lab(
			'Platelets: 2.4 lakh/cumm (1.5 - 4.5)',
			'Platelets',
			'2.4',
			'lakh/cumm',
			'1.5 - 4.5',
			'2025-09-10'
		)
	]),
	labReport('2026-01-12', [
		hba1c('7.6', '2026-01-12'),
		lab(
			'Total cholesterol: 182 mg/dL (< 200)',
			'Total cholesterol',
			'182',
			'mg/dL',
			'< 200',
			'2026-01-12'
		),
		lab(
			'LDL cholesterol: 104 mg/dL (< 100) H',
			'LDL cholesterol',
			'104',
			'mg/dL',
			'< 100',
			'2026-01-12',
			'H'
		),
		lab('HDL cholesterol: 42 mg/dL (> 40)', 'HDL cholesterol', '42', 'mg/dL', '> 40', '2026-01-12'),
		lab(
			'Triglycerides: 160 mg/dL (< 150) H',
			'Triglycerides',
			'160',
			'mg/dL',
			'< 150',
			'2026-01-12',
			'H'
		)
	]),
	labReport('2026-04-14', [
		lab(
			'Serum creatinine: 1.2 mg/dL (0.7 - 1.3)',
			'Serum creatinine',
			'1.2',
			'mg/dL',
			'0.7 - 1.3',
			'2026-04-14'
		),
		lab('eGFR: 64 mL/min/1.73m2 (> 60)', 'eGFR', '64', 'mL/min/1.73m2', '> 60', '2026-04-14')
	]),
	labReport('2026-07-08', [hba1c('7.5', '2026-07-08')]),
	labReport('2026-10-02', [
		hba1c('7.4', '2026-10-02'),
		lab(
			'LDL cholesterol: 92 mg/dL (< 100)',
			'LDL cholesterol',
			'92',
			'mg/dL',
			'< 100',
			'2026-10-02'
		)
	]),
	pharmacyBill('2025-04-21', [
		'Clopilet 75 mg x 30  1  98.00',
		'Atorva 20 mg x 30  1  142.00',
		'Glycomet 500 mg x 60  1  64.00'
	]),
	pharmacyBill('2025-11-05', ['Telma 40 mg x 30  1  210.00', 'Clopilet 75 mg x 30  1  98.00']),
	pharmacyBill('2026-08-21', [
		'Amaryl 1 mg x 30  1  120.00',
		'Glycomet 500 mg x 60  1  64.00',
		'Walking stick (rubber tip)  1  350.00'
	]),
	{
		key: 'physiotherapy-note-2025-05',
		heading: 'Physiotherapy note',
		provider: physio,
		documentType: 'consultation_note',
		documentDate: '2025-05-10',
		pages: [
			{
				lines: [
					'Session 6 of 12.',
					'Walks with a stick, needs supervision on stairs.',
					'Home exercises: 20 minutes twice a day.'
				],
				facts: [
					advice('Walks with a stick, needs supervision on stairs.'),
					advice('Home exercises: 20 minutes twice a day.')
				]
			}
		]
	},
	{
		key: 'physiotherapy-note-2026-02',
		heading: 'Physiotherapy note',
		provider: physio,
		documentType: 'consultation_note',
		documentDate: '2026-02-14',
		pages: [
			{
				lines: [
					'Review session.',
					'Walks with a stick indoors and outdoors.',
					'Grip strength improving.'
				],
				facts: [advice('Walks with a stick indoors and outdoors.')]
			}
		]
	},
	{
		// shortcut: pdf-lib's standard fonts have no Tamil glyphs and fontkit is not installed, so this
		// page is Tamil in Latin transliteration; embed Noto Sans Tamil (scripts/fonts/) once
		// @pdf-lib/fontkit is approved as a dependency.
		key: 'gp-clinic-b-tamil-advice-2026-05',
		heading: 'Advice note (Tamil, transliterated)',
		provider: gpB,
		documentType: 'other',
		documentDate: '2026-05-10',
		language: 'ta',
		pages: [
			{
				lines: [
					'Uppu kuraivaaga saappidavum.',
					'Dhinamum kaalai nadai payirchi seiyavum.',
					'Maathiraigalai thavaramal saappidavum.'
				],
				facts: [
					advice('Uppu kuraivaaga saappidavum.', 0.85),
					advice('Dhinamum kaalai nadai payirchi seiyavum.', 0.85),
					advice('Maathiraigalai thavaramal saappidavum.', 0.85)
				]
			}
		]
	}
];

/** The expected extraction for one record (an entry of scripts/seed-facts.json). */
export function extractionOf(record: SyntheticRecord): CareExtraction {
	return {
		documentType: record.documentType,
		documentDate: record.documentDate,
		providerName: record.provider.name,
		providerKind: record.provider.kind,
		language: record.language ?? 'en',
		facts: record.pages.flatMap((page, index) =>
			(page.facts ?? []).map((fact) => ({ ...fact, page: index + 1 }) as ExtractedFact)
		)
	};
}

// --- PDF rendering ----------------------------------------------------------------------------

const ink = rgb(0.1, 0.12, 0.2);
const coral = rgb(0.83, 0.27, 0.18);

function watermark(page: PDFPage, font: PDFFont) {
	const { width, height } = page.getSize();
	const size = 34;
	const textWidth = font.widthOfTextAtSize(WATERMARK, size);
	page.drawText(WATERMARK, {
		x: width / 2 - (textWidth / 2) * Math.cos(Math.PI / 4),
		y: height / 2 - (textWidth / 2) * Math.sin(Math.PI / 4),
		size,
		font,
		color: coral,
		opacity: 0.18,
		rotate: degrees(45)
	});
	page.drawText(WATERMARK, { x: 40, y: 20, size: 9, font, color: coral });
}

/** One watermarked A4 PDF. pdf-lib standard fonts only (see the Tamil shortcut above). */
// shortcut: Caveat (OFL) is not embedded because pdf-lib needs @pdf-lib/fontkit for custom fonts; prescriptions use Times Italic with jitter as the handwriting stand-in until fontkit is approved.
export async function renderRecordPdf(record: SyntheticRecord) {
	const pdf = await PDFDocument.create();
	pdf.setTitle(`${record.heading} (synthetic)`);
	pdf.setCreator('CareThread synthetic generator');
	const regular = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	const hand = await pdf.embedFont(StandardFonts.TimesRomanBoldItalic);
	const handwritten = record.style === 'handwritten';

	record.pages.forEach((spec, index) => {
		const page = pdf.addPage([595.28, 841.89]);
		const { height } = page.getSize();
		page.drawText(WATERMARK, { x: 40, y: height - 30, size: 9, font: bold, color: coral });
		page.drawText(record.provider.name, {
			x: 40,
			y: height - 60,
			size: 18,
			font: bold,
			color: ink
		});
		page.drawText('Coimbatore (synthetic address)', {
			x: 40,
			y: height - 78,
			size: 10,
			font: regular,
			color: ink
		});
		page.drawText(record.heading, { x: 40, y: height - 108, size: 14, font: bold, color: ink });
		page.drawText(
			`Patient: ${PATIENT.displayName} | Male | DOB ${dmy(PATIENT.dateOfBirth)} | Date: ${dmy(record.documentDate)}`,
			{ x: 40, y: height - 128, size: 10, font: regular, color: ink }
		);
		page.drawLine({
			start: { x: 40, y: height - 138 },
			end: { x: 555, y: height - 138 },
			thickness: 0.8,
			color: ink
		});
		let y = height - 170;
		spec.lines.forEach((line, lineIndex) => {
			const font = handwritten ? hand : regular;
			const size = handwritten ? 15 : 11.5;
			// A small, deterministic wobble so the "handwriting" does not sit on a ruler.
			const x = handwritten ? 52 + ((lineIndex * 7) % 11) : 40;
			page.drawText(line, { x, y, size, font, color: rgb(0.08, 0.14, 0.42) });
			if (spec.smudge === lineIndex) {
				const start = x + font.widthOfTextAtSize(line, size) - 4;
				for (let blot = 0; blot < 7; blot += 1)
					page.drawEllipse({
						x: start + 18 + blot * 17,
						y: y + 4 + ((blot * 5) % 7) - 3,
						xScale: 16,
						yScale: 9,
						color: rgb(0.35, 0.37, 0.45),
						opacity: 0.78
					});
			}
			y -= handwritten ? 30 : 20;
		});
		page.drawText(`Page ${index + 1} of ${record.pages.length}`, {
			x: 480,
			y: 20,
			size: 9,
			font: regular,
			color: ink
		});
		watermark(page, bold);
	});
	return pdf.save();
}
