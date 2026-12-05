// Deterministic normalisation (MASTER_PROMPT section 7 step 6). No AI and no judgement: it only
// maps names onto a shared key so the same medicine or test from two providers lines up. Values
// and units are kept exactly as printed.

// shortcut: brand list copied from SymphoCare's baselineMedicineMasterDataset plus the synthetic
// dataset's medicines; move to care/data/medicine-reference.ts when a fuller reference is needed.
const brandToGeneric: Record<string, string> = {
	dolo: 'paracetamol',
	crocin: 'paracetamol',
	calpol: 'paracetamol',
	mox: 'amoxicillin',
	pan: 'pantoprazole',
	glycomet: 'metformin',
	azee: 'azithromycin',
	amlokind: 'amlodipine',
	telma: 'telmisartan',
	atorva: 'atorvastatin',
	omez: 'omeprazole',
	cetzine: 'cetirizine',
	loxof: 'levofloxacin',
	brufen: 'ibuprofen',
	montair: 'montelukast',
	rosuvas: 'rosuvastatin',
	clopilet: 'clopidogrel',
	plavix: 'clopidogrel',
	ecosprin: 'aspirin',
	amaryl: 'glimepiride',
	lipitor: 'atorvastatin',
	thyronorm: 'levothyroxine',
	jalra: 'vildagliptin'
};

/** MASTER_PROMPT section 7: used only to list these medicines first, never for advice. */
export const bloodThinningGenerics = [
	'aspirin',
	'clopidogrel',
	'prasugrel',
	'ticagrelor',
	'warfarin',
	'acenocoumarol',
	'dabigatran',
	'rivaroxaban',
	'apixaban',
	'edoxaban',
	'heparin',
	'enoxaparin'
] as const;

const knownGenerics = new Set([
	...Object.values(brandToGeneric),
	...bloodThinningGenerics,
	'glimepiride'
]);

const dosageFormPrefix =
	/^(tab|tabs|tablet|cap|caps|capsule|inj|injection|syp|syrup|susp|oint|drops?)\b\.?\s*/i;

/** Lowercase words of a medicine name with the dosage-form prefix and strengths removed. */
function medicineWords(nameAsWritten: string) {
	return nameAsWritten
		.trim()
		.replace(dosageFormPrefix, '')
		.toLowerCase()
		.replace(/\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|units?)?\b/g, ' ')
		.replace(/[^\p{L}\s-]/gu, ' ')
		.split(/\s+/)
		.filter(Boolean);
}

/** Generic name (lowercase) for a medicine as written: brand → generic, else the cleaned name. */
export function genericName(nameAsWritten: string) {
	const words = medicineWords(nameAsWritten);
	for (const word of words) {
		if (knownGenerics.has(word)) return word;
		if (brandToGeneric[word]) return brandToGeneric[word];
	}
	return words.join(' ') || nameAsWritten.trim().toLowerCase();
}

/** Display form of a medicine name: the name as written minus its dosage-form prefix. */
export function medicineDisplayName(nameAsWritten: string) {
	return nameAsWritten.trim().replace(dosageFormPrefix, '').trim() || nameAsWritten.trim();
}

export function isBloodThinning(generic: string) {
	return (bloodThinningGenerics as readonly string[]).includes(generic.toLowerCase());
}

// shortcut: aliases copied from SymphoCare's investigation-starter-catalog for the tests in the
// synthetic dataset; move to care/data/test-aliases.ts when more tests need matching.
const testAliases: Record<string, string[]> = {
	HbA1c: [
		'hba1c',
		'glycated haemoglobin',
		'glycated hemoglobin',
		'glycosylated haemoglobin',
		'a1c'
	],
	'Fasting blood sugar': ['fbs', 'fasting blood sugar', 'fasting blood glucose', 'fasting glucose'],
	'Post prandial blood sugar': ['ppbs', 'post prandial blood sugar', 'postprandial blood sugar'],
	'Random blood sugar': ['rbs', 'random blood sugar', 'random blood glucose'],
	Creatinine: ['creatinine', 'serum creatinine', 's creatinine'],
	eGFR: ['egfr', 'estimated gfr', 'estimated glomerular filtration rate'],
	'Blood urea': ['blood urea', 'urea', 'serum urea'],
	'Total cholesterol': ['total cholesterol', 'cholesterol total', 'serum cholesterol'],
	'LDL cholesterol': ['ldl', 'ldl cholesterol', 'ldl-c', 'low density lipoprotein'],
	'HDL cholesterol': ['hdl', 'hdl cholesterol', 'hdl-c', 'high density lipoprotein'],
	Triglycerides: ['triglycerides', 'tg', 'serum triglycerides'],
	Haemoglobin: ['hb', 'haemoglobin', 'hemoglobin', 'hgb'],
	'Platelet count': ['platelet count', 'platelets', 'plt'],
	'Total leucocyte count': [
		'tlc',
		'wbc',
		'total leucocyte count',
		'total leukocyte count',
		'wbc count'
	],
	ESR: ['esr', 'erythrocyte sedimentation rate'],
	TSH: ['tsh', 'thyroid stimulating hormone'],
	CRP: ['crp', 'c-reactive protein', 'c reactive protein'],
	'Uric acid': ['uric acid', 'serum uric acid'],
	'Vitamin B12': ['vitamin b12', 'b12'],
	'Vitamin D': ['vitamin d', '25-hydroxy vitamin d', '25 oh vitamin d']
};

const aliasIndex = new Map<string, string>(
	Object.entries(testAliases).flatMap(([name, aliases]) =>
		aliases.map((alias) => [alias, name] as const)
	)
);

const simplifyTest = (value: string) =>
	value
		.toLowerCase()
		.replace(/\(.*?\)/g, ' ')
		.replace(/[^\p{L}\p{N}\s-]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Shared test name for a test as written, or the cleaned name itself when it has no alias. */
export function normaliseTestName(testAsWritten: string) {
	const simple = simplifyTest(testAsWritten);
	const bracketed = testAsWritten.match(/\(([^)]+)\)/)?.[1];
	return (
		aliasIndex.get(simple) ??
		(bracketed ? aliasIndex.get(simplifyTest(bracketed)) : undefined) ??
		(simple || testAsWritten.trim())
	);
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function iso(year: number, month: number, day: number) {
	const date = new Date(Date.UTC(year, month - 1, day));
	if (
		date.getUTCFullYear() !== year ||
		date.getUTCMonth() !== month - 1 ||
		date.getUTCDate() !== day
	)
		return null;
	return date.toISOString().slice(0, 10);
}

const fullYear = (value: string) => {
	const year = Number(value);
	return value.length === 2 ? 2000 + year : year;
};

/**
 * A printed date to ISO (YYYY-MM-DD), or null when it is not a complete date. Indian records
 * write day first, so 03/04/2025 is 3 April 2025.
 */
export function toIsoDate(value: string | null | undefined): string | null {
	if (!value) return null;
	const text = value.trim();
	let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
	if (match) return iso(Number(match[1]), Number(match[2]), Number(match[3]));
	match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
	if (match) return iso(fullYear(match[3]), Number(match[2]), Number(match[1]));
	match = text.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?[\s,-]+(\d{4})$/i);
	if (match) {
		const month = months.indexOf(match[2].toLowerCase()) + 1;
		return month ? iso(Number(match[3]), month, Number(match[1])) : null;
	}
	match = text.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i);
	if (match) {
		const month = months.indexOf(match[1].toLowerCase()) + 1;
		return month ? iso(Number(match[3]), month, Number(match[2])) : null;
	}
	return null;
}

const providerNoise = new Set(['the', 'pvt', 'ltd', 'private', 'limited', 'and', '&']);

/** Key for matching providers: lowercase words without punctuation or legal suffixes. */
export function providerKey(name: string) {
	return name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.split(/\s+/)
		.filter((word) => word && !providerNoise.has(word))
		.join(' ');
}

/** Same provider when the keys match or one contains the other ("Hospital A" vs "Hospital A, Coimbatore"). */
export function sameProvider(a: string, b: string) {
	const left = providerKey(a);
	const right = providerKey(b);
	if (!left || !right) return false;
	return left === right || ` ${left} `.includes(` ${right} `) || ` ${right} `.includes(` ${left} `);
}
