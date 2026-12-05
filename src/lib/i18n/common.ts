import type { Dict } from './index';

// Shell strings (navigation, generic states). Tamil drafted for the demo; review before release.
export const common = {
	appName: { en: 'CareThread', ta: 'CareThread' },
	home: { en: 'Home', ta: 'முகப்பு' },
	records: { en: 'Records', ta: 'பதிவுகள்' },
	brief: { en: 'Brief', ta: 'சுருக்கம்' },
	share: { en: 'Share', ta: 'பகிர்' },
	more: { en: 'More', ta: 'மேலும்' },
	timeline: { en: 'Timeline', ta: 'காலவரிசை' },
	medicines: { en: 'Medicines', ta: 'மருந்துகள்' },
	labs: { en: 'Labs', ta: 'பரிசோதனைகள்' },
	conditions: { en: 'Conditions & allergies', ta: 'நோய்கள் & ஒவ்வாமைகள்' },
	review: { en: 'Review', ta: 'சரிபார்ப்பு' },
	upload: { en: 'Upload', ta: 'பதிவேற்று' },
	emergencyCard: { en: 'Emergency card', ta: 'அவசர அட்டை' },
	circle: { en: 'Circle', ta: 'குடும்ப வட்டம்' },
	consent: { en: 'Consent', ta: 'ஒப்புதல்' },
	metrics: { en: 'Metrics', ta: 'அளவீடுகள்' },
	settings: { en: 'Settings', ta: 'அமைப்புகள்' },
	signOut: { en: 'Sign out', ta: 'வெளியேறு' },
	close: { en: 'Close', ta: 'மூடு' },
	loading: { en: 'Loading…', ta: 'ஏற்றுகிறது…' },
	notBuilt: { en: 'Not built yet', ta: 'இன்னும் உருவாக்கப்படவில்லை' },
	errorTitle: { en: 'Something went wrong', ta: 'ஏதோ தவறு நடந்தது' },
	demoBanner: {
		en: 'Demo deployment — synthetic data only. Any mobile number signs in with code 246810.',
		ta: 'டெமோ பதிப்பு — செயற்கைத் தரவு மட்டும். எந்தக் கைபேசி எண்ணும் 246810 என்ற குறியீட்டுடன் உள்நுழையலாம்.'
	},
	patient: { en: 'Patient', ta: 'நோயாளர்' },
	switchPatient: { en: 'Switch patient', ta: 'நோயாளரை மாற்று' },
	currentPatient: { en: 'current', ta: 'தற்போது' },
	addPatient: { en: 'Add another patient', ta: 'மற்றொரு நோயாளரைச் சேர்' },
	noAdvice: {
		en: 'CareThread shows what your records say. It does not give medical advice.',
		ta: 'CareThread உங்கள் பதிவுகளில் உள்ளதைக் காட்டுகிறது. இது மருத்துவ ஆலோசனை வழங்காது.'
	}
} satisfies Dict;
