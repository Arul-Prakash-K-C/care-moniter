import type { Dict } from './index';

// Record views (home, timeline, medicines, labs, conditions, metrics). Tamil drafted for the
// demo; review before release. Wording states what records say, never a clinical judgement.
export const records = {
	// Shared
	verified: { en: 'Checked by family', ta: 'குடும்பத்தினர் சரிபார்த்தது' },
	auto: { en: 'From record, not checked yet', ta: 'பதிவிலிருந்து, இன்னும் சரிபார்க்கவில்லை' },
	source: { en: 'Source', ta: 'மூலம்' },
	sources: { en: 'Sources', ta: 'மூலங்கள்' },
	page: { en: 'page', ta: 'பக்கம்' },
	noSource: { en: 'No source page linked', ta: 'மூலப் பக்கம் இணைக்கப்படவில்லை' },
	undated: { en: 'No date', ta: 'தேதி இல்லை' },
	noProvider: { en: 'Provider not known', ta: 'மருத்துவமனை தெரியவில்லை' },
	saving: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	saved: { en: 'Saved', ta: 'சேமிக்கப்பட்டது' },
	actionFailed: {
		en: 'That did not save. Please try again.',
		ta: 'சேமிக்கவில்லை. மீண்டும் முயற்சிக்கவும்.'
	},
	ownerOnly: {
		en: 'Only the owner of this circle can change this.',
		ta: 'இதை வட்டத்தின் உரிமையாளர் மட்டுமே மாற்ற முடியும்.'
	},
	emptyRecords: {
		en: 'Nothing here yet. Upload or scan records to fill this in.',
		ta: 'இங்கே இன்னும் எதுவும் இல்லை. நிரப்ப பதிவுகளைப் பதிவேற்றவும் அல்லது ஸ்கேன் செய்யவும்.'
	},
	uploadRecords: { en: 'Upload records', ta: 'பதிவுகளைப் பதிவேற்று' },

	// Home
	homeTitle: { en: 'Home', ta: 'முகப்பு' },
	years: { en: 'years', ta: 'வயது' },
	documents: { en: 'Documents', ta: 'ஆவணங்கள்' },
	toReview: { en: 'Facts to review', ta: 'சரிபார்க்க வேண்டியவை' },
	gaps: { en: 'Gaps', ta: 'விடுபட்டவை' },
	scanRecords: { en: 'Scan records', ta: 'பதிவுகளை ஸ்கேன் செய்' },
	emergencyBrief: { en: 'Emergency brief', ta: 'அவசர சுருக்கம்' },
	share: { en: 'Share', ta: 'பகிர்' },
	emergencyCard: { en: 'Emergency card', ta: 'அவசர அட்டை' },
	needsAttention: { en: 'Needs attention', ta: 'கவனிக்க வேண்டியவை' },
	allClear: {
		en: 'Nothing waiting for you right now.',
		ta: 'இப்போது உங்களுக்காக எதுவும் காத்திருக்கவில்லை.'
	},
	attentionReview: { en: 'facts to check in Review', ta: 'சரிபார்ப்பில் பார்க்க வேண்டிய தகவல்கள்' },
	attentionMedicines: {
		en: 'medicines to confirm in "Taking today?"',
		ta: '"இன்று எடுக்கிறாரா?" பட்டியலில் உறுதிசெய்ய வேண்டிய மருந்துகள்'
	},
	attentionAllergies: {
		en: 'Allergies not recorded yet: add them or confirm "no known allergies"',
		ta: 'ஒவ்வாமைகள் இன்னும் பதிவு செய்யப்படவில்லை: சேர்க்கவும் அல்லது "அறியப்பட்ட ஒவ்வாமை இல்லை" என உறுதிசெய்யவும்'
	},
	attentionProcessing: { en: 'documents still being read', ta: 'இன்னும் படிக்கப்படும் ஆவணங்கள்' },
	attentionFailed: { en: 'documents could not be read', ta: 'படிக்க முடியாத ஆவணங்கள்' },
	attentionGaps: { en: 'gaps in the records', ta: 'பதிவுகளில் விடுபட்டவை' },
	noCircleTitle: { en: 'Set up your care circle', ta: 'உங்கள் பராமரிப்பு வட்டத்தை அமைக்கவும்' },
	noCircleBody: {
		en: 'Create a circle, add the patient and record consent before adding records.',
		ta: 'பதிவுகளைச் சேர்க்கும் முன் வட்டத்தை உருவாக்கி, நோயாளியைச் சேர்த்து, ஒப்புதலைப் பதிவு செய்யவும்.'
	},
	startSetup: { en: 'Start setup', ta: 'அமைப்பைத் தொடங்கு' },

	// Timeline and gaps
	timelineTitle: { en: 'Timeline', ta: 'காலவரிசை' },
	byDate: { en: 'By date', ta: 'தேதி வாரியாக' },
	byProvider: { en: 'By provider', ta: 'மருத்துவமனை வாரியாக' },
	admission: { en: 'Admission', ta: 'அனுமதி' },
	visit: { en: 'Visit', ta: 'வருகை' },
	test: { en: 'Test', ta: 'பரிசோதனை' },
	gap_diagnosis: { en: 'no diagnosis found', ta: 'நோயறிதல் காணப்படவில்லை' },
	gap_medication: { en: 'no medicines found', ta: 'மருந்துகள் காணப்படவில்லை' },
	gap_advice: { en: 'no advice found', ta: 'அறிவுரை காணப்படவில்லை' },
	gap_follow_up: { en: 'no follow-up advice found', ta: 'தொடர் சந்திப்பு அறிவுரை காணப்படவில்லை' },
	status_uploaded: { en: 'Uploaded', ta: 'பதிவேற்றப்பட்டது' },
	status_processing: { en: 'Being read', ta: 'படிக்கப்படுகிறது' },
	status_needs_review: { en: 'Needs review', ta: 'சரிபார்ப்பு தேவை' },
	status_ready: { en: 'Ready', ta: 'தயார்' },
	status_failed: { en: 'Could not be read', ta: 'படிக்க முடியவில்லை' },

	// Medicines
	medicinesTitle: { en: 'Medicines', ta: 'மருந்துகள்' },
	takingToday: { en: 'Taking today?', ta: 'இன்று எடுக்கிறாரா?' },
	takingTodayHelp: {
		en: 'For each medicine found in the records, say whether it is being taken now.',
		ta: 'பதிவுகளில் உள்ள ஒவ்வொரு மருந்தும் இப்போது எடுக்கப்படுகிறதா எனக் குறிப்பிடவும்.'
	},
	checklistDone: {
		en: 'Every medicine has been confirmed.',
		ta: 'எல்லா மருந்துகளும் உறுதிசெய்யப்பட்டன.'
	},
	yesTaking: { en: 'Yes, taking', ta: 'ஆம், எடுக்கிறார்' },
	noStopped: { en: 'No, stopped', ta: 'இல்லை, நிறுத்தப்பட்டது' },
	markTaking: { en: 'Mark taking', ta: 'எடுக்கிறார் எனக் குறி' },
	markStopped: { en: 'Mark stopped', ta: 'நிறுத்தப்பட்டது எனக் குறி' },
	tabTaking: { en: 'Taking', ta: 'எடுக்கிறார்' },
	tabUnconfirmed: { en: 'Unconfirmed', ta: 'உறுதிசெய்யப்படாதவை' },
	tabStopped: { en: 'Stopped', ta: 'நிறுத்தப்பட்டவை' },
	bloodThinning: { en: 'Blood-thinning list', ta: 'இரத்தம் மெலிக்கும் பட்டியல்' },
	firstSeen: { en: 'First seen', ta: 'முதலில் பார்த்தது' },
	lastSeen: { en: 'Last seen', ta: 'கடைசியாகப் பார்த்தது' },
	history: { en: 'History and sources', ta: 'வரலாறு மற்றும் மூலங்கள்' },
	onLatest: { en: 'On latest prescription from', ta: 'சமீபத்திய மருந்துச்சீட்டில் உள்ளது:' },
	notOnNewer: {
		en: 'Not on the newer prescription from',
		ta: 'புதிய மருந்துச்சீட்டில் இல்லை:'
	},
	listedBy: {
		en: 'Listed by {n} providers. Confirm.',
		ta: '{n} மருத்துவர்கள் பட்டியலிட்டுள்ளனர். உறுதிசெய்யவும்.'
	},
	noMedicines: { en: 'No medicines in this list.', ta: 'இந்தப் பட்டியலில் மருந்துகள் இல்லை.' },

	// Labs
	labsTitle: { en: 'Lab results', ta: 'பரிசோதனை முடிவுகள்' },
	labsNotice: {
		en: 'Values, ranges and flags exactly as printed on the reports.',
		ta: 'மதிப்புகள், வரம்புகள், குறிகள் அறிக்கைகளில் அச்சிடப்பட்டபடியே.'
	},
	sampleDate: { en: 'Sample date', ta: 'மாதிரி தேதி' },
	value: { en: 'Value', ta: 'மதிப்பு' },
	rangeAsPrinted: { en: 'Range as printed', ta: 'அச்சிடப்பட்ட வரம்பு' },
	flagAsPrinted: { en: 'Flag as printed', ta: 'அச்சிடப்பட்ட குறி' },
	trend_increased: { en: 'Went up', ta: 'உயர்ந்தது' },
	trend_decreased: { en: 'Went down', ta: 'குறைந்தது' },
	trend_stable: { en: 'About the same', ta: 'ஏறக்குறைய அதே' },
	trend_not_comparable: {
		en: 'Values cannot be compared (different units or not numbers)',
		ta: 'மதிப்புகளை ஒப்பிட முடியாது (வேறு அலகுகள் அல்லது எண்கள் அல்ல)'
	},
	trend_single: { en: 'One result', ta: 'ஒரு முடிவு' },
	trendFrom: { en: 'from', ta: 'இலிருந்து' },
	trendTo: { en: 'to', ta: 'வரை' },
	results: { en: 'results', ta: 'முடிவுகள்' },
	noLabs: { en: 'No lab results yet.', ta: 'இன்னும் பரிசோதனை முடிவுகள் இல்லை.' },

	// Conditions and allergies
	conditionsTitle: { en: 'Conditions & allergies', ta: 'நோய்கள் & ஒவ்வாமைகள்' },
	conditions: { en: 'Conditions in the records', ta: 'பதிவுகளில் உள்ள நோய்கள்' },
	noConditions: { en: 'No conditions found yet.', ta: 'இன்னும் நோய்கள் எதுவும் இல்லை.' },
	firstDocumented: { en: 'First documented', ta: 'முதலில் பதிவானது' },
	lastDocumented: { en: 'Last documented', ta: 'கடைசியாகப் பதிவானது' },
	allergies: { en: 'Allergies', ta: 'ஒவ்வாமைகள்' },
	allergyNoneRecorded: {
		en: 'No allergies recorded. Add one, or confirm there are no known allergies.',
		ta: 'ஒவ்வாமைகள் பதிவு செய்யப்படவில்லை. ஒன்றைச் சேர்க்கவும் அல்லது அறியப்பட்ட ஒவ்வாமை இல்லை என உறுதிசெய்யவும்.'
	},
	allergyNoneConfirmed: {
		en: 'No known allergies, confirmed by the owner on',
		ta: 'அறியப்பட்ட ஒவ்வாமை இல்லை, உரிமையாளர் உறுதிசெய்த தேதி'
	},
	recordedByCaregiver: { en: 'Added by family', ta: 'குடும்பத்தினர் சேர்த்தது' },
	reaction: { en: 'Reaction', ta: 'எதிர்வினை' },
	addAllergy: { en: 'Add allergy', ta: 'ஒவ்வாமையைச் சேர்' },
	substance: { en: 'Substance', ta: 'பொருள்' },
	substanceHint: { en: 'For example: sulfa drugs', ta: 'உதாரணம்: சல்பா மருந்துகள்' },
	reactionOptional: { en: 'Reaction (optional)', ta: 'எதிர்வினை (விருப்பம்)' },
	confirmNka: { en: 'Confirm no known allergies', ta: 'அறியப்பட்ட ஒவ்வாமை இல்லை என உறுதிசெய்' },
	confirmNkaHelp: {
		en: 'Only confirm this if you are sure. It appears on the emergency brief.',
		ta: 'உறுதியாகத் தெரிந்தால் மட்டுமே இதை உறுதிசெய்யவும். இது அவசர சுருக்கத்தில் தோன்றும்.'
	},

	// Metrics
	metricsTitle: { en: 'Task timing', ta: 'பணி நேர அளவீடு' },
	metricsHelp: {
		en: 'Time the same task with paper records and with CareThread, then compare.',
		ta: 'ஒரே பணியை காகிதப் பதிவுகளுடனும் CareThread உடனும் நேரம் அளந்து ஒப்பிடவும்.'
	},
	task: { en: 'Task', ta: 'பணி' },
	mode: { en: 'Using', ta: 'பயன்படுத்துவது' },
	task_build_brief: { en: 'Build the emergency brief', ta: 'அவசர சுருக்கத்தைத் தயாரி' },
	task_find_five_facts: {
		en: 'Find five facts (allergies, current medicines, blood-thinning medicine, previous stroke date, last HbA1c)',
		ta: 'ஐந்து தகவல்களைக் கண்டுபிடி (ஒவ்வாமைகள், தற்போதைய மருந்துகள், இரத்தம் மெலிக்கும் மருந்து, முந்தைய பக்கவாதத் தேதி, கடைசி HbA1c)'
	},
	mode_paper: { en: 'Paper', ta: 'காகிதம்' },
	mode_app: { en: 'CareThread', ta: 'CareThread' },
	start: { en: 'Start timer', ta: 'நேரத்தைத் தொடங்கு' },
	starting: { en: 'Starting…', ta: 'தொடங்குகிறது…' },
	running: { en: 'Timer running', ta: 'நேரம் ஓடுகிறது' },
	stop: { en: 'Stop and save', ta: 'நிறுத்தி சேமி' },
	cancelTimer: { en: 'Discard timer', ta: 'நேரத்தை நீக்கு' },
	factsFound: { en: 'Facts found', ta: 'கண்டுபிடித்த தகவல்கள்' },
	questionsAsked: { en: 'Questions asked', ta: 'கேட்ட கேள்விகள்' },
	effort: { en: 'Effort (1 easy – 5 hard)', ta: 'முயற்சி (1 எளிது – 5 கடினம்)' },
	notes: {
		en: 'Notes (optional, no health details)',
		ta: 'குறிப்புகள் (விருப்பம், உடல்நலத் தகவல் வேண்டாம்)'
	},
	comparison: { en: 'Comparison', ta: 'ஒப்பீடு' },
	runs: { en: 'Runs', ta: 'முறைகள்' },
	avgTime: { en: 'Average time', ta: 'சராசரி நேரம்' },
	avgFacts: { en: 'Average facts', ta: 'சராசரி தகவல்கள்' },
	avgQuestions: { en: 'Average questions', ta: 'சராசரி கேள்விகள்' },
	avgEffort: { en: 'Average effort', ta: 'சராசரி முயற்சி' },
	recentRuns: { en: 'Recent runs', ta: 'சமீபத்திய முறைகள்' },
	noRuns: { en: 'No timed runs yet.', ta: 'இன்னும் நேர அளவீடுகள் இல்லை.' },
	time: { en: 'Time', ta: 'நேரம்' }
} satisfies Dict;
