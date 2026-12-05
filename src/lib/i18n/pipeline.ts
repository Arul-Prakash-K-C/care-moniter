import type { Dict, Lang } from './index';
import type { FactKind } from '$lib/types/care';

// Upload, documents and review strings. Tamil drafted for the demo; review before release.
export const pipeline = {
	uploadTitle: { en: 'Upload records', ta: 'பதிவுகளைப் பதிவேற்று' },
	uploadIntro: {
		en: 'Photograph each page or choose a PDF. Several photos become one document.',
		ta: 'ஒவ்வொரு பக்கத்தையும் புகைப்படம் எடுக்கவும் அல்லது PDF-ஐத் தேர்வுசெய்யவும். பல புகைப்படங்கள் ஒரே ஆவணமாகும்.'
	},
	scanCamera: { en: 'Scan with camera', ta: 'கேமராவால் ஸ்கேன் செய்' },
	chooseFiles: { en: 'Choose photos or PDF', ta: 'புகைப்படங்கள் அல்லது PDF தேர்வுசெய்' },
	enhance: {
		en: 'Make photos easier to read (black and white, more contrast)',
		ta: 'புகைப்படங்களை எளிதாகப் படிக்கும்படி செய் (கருப்பு-வெள்ளை, அதிக மாறுபாடு)'
	},
	titleLabel: { en: 'Name (optional)', ta: 'பெயர் (விருப்பம்)' },
	titleHint: {
		en: 'Leave blank to use the file name.',
		ta: 'காலியாக விட்டால் கோப்பின் பெயர் பயன்படுத்தப்படும்.'
	},
	pages: { en: 'Pages', ta: 'பக்கங்கள்' },
	page: { en: 'Page', ta: 'பக்கம்' },
	rotate: { en: 'Rotate', ta: 'சுழற்று' },
	remove: { en: 'Remove', ta: 'நீக்கு' },
	preparing: { en: 'Preparing photos…', ta: 'புகைப்படங்களைத் தயார் செய்கிறது…' },
	uploadButton: { en: 'Upload and read', ta: 'பதிவேற்றி படி' },
	uploading: { en: 'Uploading and reading', ta: 'பதிவேற்றி படிக்கிறது' },
	noPages: { en: 'No pages yet.', ta: 'இன்னும் பக்கங்கள் இல்லை.' },
	pdfOnlyOne: {
		en: 'Upload one PDF at a time, or several photos together.',
		ta: 'ஒரு நேரத்தில் ஒரு PDF அல்லது பல புகைப்படங்களைப் பதிவேற்றவும்.'
	},
	photoFailed: {
		en: 'This photo could not be prepared. Try taking it again.',
		ta: 'இந்தப் புகைப்படத்தைத் தயார் செய்ய முடியவில்லை. மீண்டும் எடுக்கவும்.'
	},
	demoFallback: {
		en: 'Demo mode: no AI reader is set up, so the synthetic demo documents load pre-extracted facts.',
		ta: 'டெமோ முறை: AI வாசிப்பான் அமைக்கப்படவில்லை, எனவே மாதிரி ஆவணங்கள் முன்பே எடுக்கப்பட்ட தகவல்களை ஏற்றும்.'
	},
	preExtracted: { en: 'Pre-extracted (demo)', ta: 'முன்பே எடுக்கப்பட்டது (டெமோ)' },
	abdmTitle: { en: 'Connect ABHA (demo)', ta: 'ABHA இணை (டெமோ)' },
	abdmIntro: {
		en: 'Simulated: this loads a synthetic sample bundle. It does not connect to ABHA or ABDM.',
		ta: 'உருவகப்படுத்தப்பட்டது: இது ஒரு மாதிரி தொகுப்பை ஏற்றுகிறது. இது ABHA அல்லது ABDM-உடன் இணைக்காது.'
	},
	abdmButton: { en: 'Load simulated records', ta: 'உருவகப் பதிவுகளை ஏற்று' },
	abdmLoading: { en: 'Loading simulated records…', ta: 'உருவகப் பதிவுகளை ஏற்றுகிறது…' },
	abdmUnavailable: {
		en: 'The simulated bundle is not installed on this server.',
		ta: 'உருவகத் தொகுப்பு இந்தச் சர்வரில் நிறுவப்படவில்லை.'
	},
	abdmDone: { en: 'Simulated records loaded', ta: 'உருவகப் பதிவுகள் ஏற்றப்பட்டன' },
	simulated: { en: 'Simulated', ta: 'உருவகம்' },

	documentsTitle: { en: 'Records', ta: 'பதிவுகள்' },
	uploadNew: { en: 'Upload', ta: 'பதிவேற்று' },
	filterProvider: { en: 'Provider', ta: 'மருத்துவமனை/நிலையம்' },
	filterType: { en: 'Type', ta: 'வகை' },
	filterFrom: { en: 'From', ta: 'இருந்து' },
	filterTo: { en: 'To', ta: 'வரை' },
	allProviders: { en: 'All providers', ta: 'அனைத்தும்' },
	allTypes: { en: 'All types', ta: 'அனைத்து வகைகளும்' },
	applyFilters: { en: 'Filter', ta: 'வடிகட்டு' },
	clearFilters: { en: 'Clear', ta: 'அழி' },
	noDocuments: {
		en: 'No records yet. Upload a prescription, report or discharge summary to start.',
		ta: 'இன்னும் பதிவுகள் இல்லை. தொடங்க மருந்துச்சீட்டு, அறிக்கை அல்லது டிஸ்சார்ஜ் சுருக்கத்தைப் பதிவேற்றவும்.'
	},
	noMatches: {
		en: 'No records match these filters.',
		ta: 'இந்த வடிகட்டிகளுக்குப் பதிவுகள் இல்லை.'
	},
	toReview: { en: 'to review', ta: 'சரிபார்க்க' },
	dateUnknown: { en: 'Date not found', ta: 'தேதி இல்லை' },
	providerUnknown: { en: 'Provider not found', ta: 'நிலையம் இல்லை' },

	backToRecords: { en: 'Records', ta: 'பதிவுகள்' },
	uploadedBanner: { en: 'Uploaded.', ta: 'பதிவேற்றப்பட்டது.' },
	duplicateBanner: {
		en: 'This looks like a page you uploaded before. It was kept; remove it later if it is a copy.',
		ta: 'இது முன்பு பதிவேற்றிய பக்கம் போல் தெரிகிறது. அது வைக்கப்பட்டது.'
	},
	openPdfPage: { en: 'Open page in PDF viewer', ta: 'PDF பார்வையில் பக்கத்தைத் திற' },
	previousPage: { en: 'Previous page', ta: 'முந்தைய பக்கம்' },
	nextPage: { en: 'Next page', ta: 'அடுத்த பக்கம்' },
	pageImageAlt: { en: 'Page image', ta: 'பக்கப் படம்' },
	imageFailed: { en: 'This page could not be shown.', ta: 'இந்தப் பக்கத்தைக் காட்ட முடியவில்லை.' },
	extracted: { en: 'From this record', ta: 'இந்தப் பதிவிலிருந்து' },
	noFacts: {
		en: 'Nothing was taken from this record yet.',
		ta: 'இந்தப் பதிவிலிருந்து இன்னும் எதுவும் எடுக்கப்படவில்லை.'
	},
	showPage: { en: 'Show page', ta: 'பக்கத்தைக் காட்டு' },
	reviewNow: { en: 'Review items', ta: 'சரிபார்' },
	retry: { en: 'Try again', ta: 'மீண்டும் முயற்சி' },
	retrying: { en: 'Reading again…', ta: 'மீண்டும் படிக்கிறது…' },
	failedText: {
		en: 'This record could not be read yet. Your pages are saved.',
		ta: 'இந்தப் பதிவை இன்னும் படிக்க முடியவில்லை. உங்கள் பக்கங்கள் சேமிக்கப்பட்டுள்ளன.'
	},
	failedNoProvider: {
		en: 'No AI reader is set up on this server, so it could not be read automatically.',
		ta: 'இந்தச் சர்வரில் AI வாசிப்பான் அமைக்கப்படவில்லை.'
	},
	processingText: {
		en: 'Reading this record. Refresh in a moment.',
		ta: 'இந்தப் பதிவைப் படிக்கிறது. சிறிது நேரத்தில் புதுப்பிக்கவும்.'
	},
	refresh: { en: 'Refresh', ta: 'புதுப்பி' },

	reviewTitle: { en: 'Review', ta: 'சரிபார்ப்பு' },
	reviewIntro: {
		en: 'Check each item against the page. Confirm it, correct it to match the page, or reject it.',
		ta: 'ஒவ்வொன்றையும் பக்கத்துடன் ஒப்பிடவும். உறுதிசெய், திருத்து அல்லது நிராகரி.'
	},
	reviewReadOnly: {
		en: 'Only the owner can confirm or correct items. You can still see them.',
		ta: 'உரிமையாளர் மட்டுமே உறுதிசெய்ய அல்லது திருத்த முடியும்.'
	},
	reviewEmpty: { en: 'Nothing to review.', ta: 'சரிபார்க்க எதுவும் இல்லை.' },
	confirm: { en: 'Confirm', ta: 'உறுதிசெய்' },
	correct: { en: 'Correct', ta: 'திருத்து' },
	reject: { en: 'Reject', ta: 'நிராகரி' },
	saveCorrection: { en: 'Save correction', ta: 'திருத்தத்தைச் சேமி' },
	cancel: { en: 'Cancel', ta: 'ரத்துசெய்' },
	saving: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	chooseKind: { en: 'What does this line say?', ta: 'இந்த வரி என்ன சொல்கிறது?' },
	sourceQuote: { en: 'On the page', ta: 'பக்கத்தில்' },
	confidence: { en: 'Reader confidence', ta: 'வாசிப்பு நம்பிக்கை' },
	openSource: { en: 'Open page', ta: 'பக்கத்தைத் திற' },
	fromRecord: {
		en: 'From record, not yet checked',
		ta: 'பதிவிலிருந்து, இன்னும் சரிபார்க்கப்படவில்லை'
	},
	familyVerified: { en: 'Family-verified', ta: 'குடும்பம் சரிபார்த்தது' },
	corrected: { en: 'Corrected by family', ta: 'குடும்பம் திருத்தியது' },
	rejected: { en: 'Rejected', ta: 'நிராகரிக்கப்பட்டது' }
} satisfies Dict;

export const statusLabels = {
	uploaded: { en: 'Uploaded', ta: 'பதிவேற்றப்பட்டது' },
	processing: { en: 'Reading', ta: 'படிக்கிறது' },
	needs_review: { en: 'Needs review', ta: 'சரிபார்க்க வேண்டும்' },
	ready: { en: 'Ready', ta: 'தயார்' },
	failed: { en: 'Could not read', ta: 'படிக்க முடியவில்லை' }
} satisfies Dict;

export const documentTypeLabels = {
	discharge_summary: { en: 'Discharge summary', ta: 'டிஸ்சார்ஜ் சுருக்கம்' },
	prescription: { en: 'Prescription', ta: 'மருந்துச்சீட்டு' },
	lab_report: { en: 'Lab report', ta: 'பரிசோதனை அறிக்கை' },
	consultation_note: { en: 'Consultation note', ta: 'ஆலோசனைக் குறிப்பு' },
	imaging_report: { en: 'Scan report', ta: 'ஸ்கேன் அறிக்கை' },
	bill: { en: 'Bill', ta: 'பில்' },
	other: { en: 'Other', ta: 'மற்றவை' }
} satisfies Dict;

export const factKindLabels = {
	condition: { en: 'Condition', ta: 'நோய்' },
	medication: { en: 'Medicine', ta: 'மருந்து' },
	allergy: { en: 'Allergy', ta: 'ஒவ்வாமை' },
	lab_result: { en: 'Test result', ta: 'பரிசோதனை முடிவு' },
	admission: { en: 'Admission', ta: 'அனுமதி' },
	procedure: { en: 'Procedure', ta: 'சிகிச்சை முறை' },
	advice: { en: 'Advice', ta: 'அறிவுரை' },
	follow_up: { en: 'Follow-up', ta: 'மறு பரிசோதனை' },
	unreadable: { en: 'Unreadable', ta: 'படிக்க முடியாதது' }
} satisfies Record<FactKind, { en: string; ta: string }>;

export const fieldLabels = {
	name_as_written: { en: 'Medicine name', ta: 'மருந்தின் பெயர்' },
	strength: { en: 'Strength', ta: 'அளவு' },
	form: { en: 'Form', ta: 'வடிவம்' },
	dose: { en: 'Dose', ta: 'டோஸ்' },
	frequency: { en: 'How often', ta: 'எத்தனை முறை' },
	duration: { en: 'Duration', ta: 'காலம்' },
	route: { en: 'Route', ta: 'வழி' },
	instructions: { en: 'Instructions', ta: 'அறிவுறுத்தல்கள்' },
	test_as_written: { en: 'Test', ta: 'பரிசோதனை' },
	value: { en: 'Value', ta: 'மதிப்பு' },
	unit: { en: 'Unit', ta: 'அலகு' },
	reference_range_as_printed: { en: 'Range as printed', ta: 'அச்சிடப்பட்ட வரம்பு' },
	flag_as_printed: { en: 'Flag as printed', ta: 'அச்சிடப்பட்ட குறி' },
	sample_date: { en: 'Sample date', ta: 'மாதிரி தேதி' },
	text_as_written: { en: 'As written', ta: 'எழுதியபடி' },
	substance_as_written: { en: 'Substance', ta: 'பொருள்' },
	reaction_as_written: { en: 'Reaction', ta: 'எதிர்வினை' },
	admit_date: { en: 'Admitted', ta: 'அனுமதி தேதி' },
	discharge_date: { en: 'Discharged', ta: 'டிஸ்சார்ஜ் தேதி' },
	reason_as_written: { en: 'Reason as written', ta: 'காரணம்' },
	date: { en: 'Date', ta: 'தேதி' },
	text: { en: 'Text', ta: 'உரை' }
} satisfies Dict;

/** Value fields per kind, in display order (the form fields for corrections). */
export const kindFields: Record<Exclude<FactKind, 'unreadable'>, (keyof typeof fieldLabels)[]> = {
	medication: [
		'name_as_written',
		'strength',
		'form',
		'dose',
		'frequency',
		'duration',
		'route',
		'instructions'
	],
	lab_result: [
		'test_as_written',
		'value',
		'unit',
		'reference_range_as_printed',
		'flag_as_printed',
		'sample_date'
	],
	condition: ['text_as_written'],
	allergy: ['substance_as_written', 'reaction_as_written'],
	admission: ['admit_date', 'discharge_date', 'reason_as_written'],
	procedure: ['text_as_written', 'date'],
	advice: ['text'],
	follow_up: ['text', 'date']
};

export const dateFieldKeys = new Set(['sample_date', 'admit_date', 'discharge_date', 'date']);

/** One line of what the record says, exactly as extracted (no interpretation). */
export function factText(kind: FactKind, value: Record<string, unknown>, lang: Lang) {
	if (kind === 'unreadable')
		return lang === 'ta' ? 'படிக்க முடியாத வரி' : 'A line that could not be read';
	const fields = kindFields[kind];
	return fields
		.map((key) => value[key])
		.filter((part) => typeof part === 'string' && part.trim())
		.join(' · ');
}
