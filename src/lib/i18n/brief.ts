import type { Dict } from './index';

// Brief and emergency card strings. Tamil drafted for the demo; review before release.
export const briefText = {
	title: { en: 'Emergency brief', ta: 'அவசர சுருக்கம்' },
	kicker: { en: 'For the next hospital visit', ta: 'அடுத்த மருத்துவமனை வருகைக்கு' },
	preview: { en: 'Preview', ta: 'முன்னோட்டம்' },
	prepare: { en: 'Prepare', ta: 'தயார் செய்' },
	refresh: { en: 'Refresh preview', ta: 'முன்னோட்டத்தைப் புதுப்பி' },
	tonight: { en: 'Tonight', ta: 'இன்று இரவு' },
	tonightHelp: {
		en: 'What changed today, in your own words. Record it or type it; you can edit the text before saving.',
		ta: 'இன்று என்ன மாறியது என்பதை உங்கள் சொற்களில் சொல்லுங்கள். பதிவு செய்யலாம் அல்லது தட்டச்சு செய்யலாம்; சேமிப்பதற்கு முன் திருத்தலாம்.'
	},
	record: { en: 'Record voice note', ta: 'குரல் குறிப்பைப் பதிவு செய்' },
	stop: { en: 'Stop and transcribe', ta: 'நிறுத்தி எழுத்தாக்கு' },
	cancel: { en: 'Cancel', ta: 'ரத்து செய்' },
	recording: { en: 'Recording', ta: 'பதிவாகிறது' },
	transcribing: { en: 'Transcribing…', ta: 'எழுத்தாக்குகிறது…' },
	transcribed: {
		en: 'Transcript added below. Check and edit it before saving.',
		ta: 'எழுத்துப்படி கீழே சேர்க்கப்பட்டது. சேமிப்பதற்கு முன் சரிபார்த்துத் திருத்தவும்.'
	},
	noStt: {
		en: 'Voice transcription is not set up. Type the note instead.',
		ta: 'குரல் எழுத்தாக்கம் அமைக்கப்படவில்லை. குறிப்பைத் தட்டச்சு செய்யவும்.'
	},
	speechLanguage: { en: 'Spoken language', ta: 'பேசும் மொழி' },
	langAuto: { en: 'Detect', ta: 'தானாகக் கண்டறி' },
	langTa: { en: 'Tamil', ta: 'தமிழ்' },
	langEn: { en: 'English', ta: 'ஆங்கிலம்' },
	note: { en: 'Note', ta: 'குறிப்பு' },
	notePlaceholder: {
		en: 'For example: confused since 7 pm, did not eat dinner.',
		ta: 'உதாரணம்: மாலை 7 மணி முதல் குழப்பமாக இருக்கிறார், இரவு உணவு சாப்பிடவில்லை.'
	},
	lastSeenNormal: { en: 'Last seen normal', ta: 'கடைசியாக இயல்பாகக் காணப்பட்டது' },
	lastSeenNormalHelp: {
		en: 'Date and time (India time). Leave empty if not known.',
		ta: 'தேதியும் நேரமும் (இந்திய நேரம்). தெரியாவிட்டால் காலியாக விடவும்.'
	},
	saveNote: { en: 'Save tonight’s note', ta: 'இன்றைய குறிப்பைச் சேமி' },
	saving: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	saved: {
		en: 'Saved. The brief now shows it.',
		ta: 'சேமிக்கப்பட்டது. சுருக்கத்தில் இப்போது தெரியும்.'
	},
	lastSaved: { en: 'Last saved', ta: 'கடைசியாகச் சேமித்தது' },
	pinnedTests: { en: 'Pinned tests', ta: 'முன்னிறுத்திய பரிசோதனைகள்' },
	pinnedHelp: {
		en: 'Pinned tests are listed first under latest results (up to 6).',
		ta: 'முன்னிறுத்திய பரிசோதனைகள் சமீபத்திய முடிவுகளில் முதலில் வரும் (6 வரை).'
	},
	noTests: {
		en: 'No test results in the records yet.',
		ta: 'பதிவுகளில் இன்னும் பரிசோதனை முடிவுகள் இல்லை.'
	},
	savePins: { en: 'Save pinned tests', ta: 'முன்னிறுத்தியவற்றைச் சேமி' },
	pinsSaved: { en: 'Pinned tests saved.', ta: 'முன்னிறுத்திய பரிசோதனைகள் சேமிக்கப்பட்டன.' },
	pdf: { en: 'PDF to print', ta: 'அச்சிட PDF' },
	pdfHelp: {
		en: 'One A4 page. Paste a share link to print its QR code on the page.',
		ta: 'ஒரு A4 பக்கம். பகிர்வு இணைப்பை ஒட்டினால் அதன் QR குறியீடு பக்கத்தில் அச்சாகும்.'
	},
	shareLink: { en: 'Share link (optional)', ta: 'பகிர்வு இணைப்பு (விருப்பம்)' },
	createShare: { en: 'Create a share link', ta: 'பகிர்வு இணைப்பை உருவாக்கு' },
	downloadPdf: { en: 'Download PDF', ta: 'PDF பதிவிறக்கு' },
	generating: { en: 'Generating…', ta: 'உருவாக்குகிறது…' },
	failed: {
		en: 'That did not work. Please try again.',
		ta: 'அது வேலை செய்யவில்லை. மீண்டும் முயற்சிக்கவும்.'
	},
	micBlocked: {
		en: 'The microphone could not be started. Allow it in the browser, or type the note.',
		ta: 'மைக்ரோஃபோனைத் தொடங்க முடியவில்லை. உலாவியில் அனுமதிக்கவும், அல்லது குறிப்பைத் தட்டச்சு செய்யவும்.'
	},
	noAdvice: {
		en: 'The brief shows what your records say and where. It does not give medical advice.',
		ta: 'சுருக்கம் உங்கள் பதிவுகளில் உள்ளதையும் அது எங்கே உள்ளது என்பதையும் காட்டுகிறது. இது மருத்துவ ஆலோசனை வழங்காது.'
	},

	cardTitle: { en: 'Emergency card', ta: 'அவசர அட்டை' },
	cardKicker: { en: 'For strangers in an emergency', ta: 'அவசரத்தில் அந்நியர்களுக்கு' },
	cardIntro: {
		en: 'Anyone who scans the QR sees this card without a PIN. Choose only what a stranger needs. You get an alert when it is opened.',
		ta: 'QR-ஐ ஸ்கேன் செய்யும் எவரும் PIN இல்லாமல் இந்த அட்டையைப் பார்க்கலாம். அந்நியருக்குத் தேவையானதை மட்டும் தேர்வு செய்யவும். திறக்கப்பட்டால் உங்களுக்கு அறிவிப்பு வரும்.'
	},
	fields: { en: 'Fields on the card', ta: 'அட்டையில் உள்ள விவரங்கள்' },
	f_name: { en: 'Name', ta: 'பெயர்' },
	f_age: { en: 'Age', ta: 'வயது' },
	f_conditions: { en: 'Conditions', ta: 'நோய்கள்' },
	f_allergies: { en: 'Allergies', ta: 'ஒவ்வாமைகள்' },
	f_bloodThinning: { en: 'Blood-thinning medicines', ta: 'இரத்தம் மெலிக்கும் மருந்துகள்' },
	f_otherMedicines: { en: 'Other current medicines', ta: 'பிற தற்போதைய மருந்துகள்' },
	f_bloodGroup: { en: 'Blood group', ta: 'இரத்த வகை' },
	f_preferredLanguage: { en: 'Preferred language', ta: 'விருப்ப மொழி' },
	f_emergencyContacts: { en: 'Emergency contacts', ta: 'அவசர தொடர்புகள்' },
	saveCard: { en: 'Save card', ta: 'அட்டையைச் சேமி' },
	createCard: { en: 'Create card', ta: 'அட்டையை உருவாக்கு' },
	cardSaved: {
		en: 'Card saved with today’s records. The QR stays the same.',
		ta: 'இன்றைய பதிவுகளுடன் அட்டை சேமிக்கப்பட்டது. QR மாறாது.'
	},
	status: { en: 'Status', ta: 'நிலை' },
	on: { en: 'On', ta: 'இயக்கத்தில்' },
	off: { en: 'Off', ta: 'நிறுத்தப்பட்டது' },
	noCard: { en: 'No card yet.', ta: 'இன்னும் அட்டை இல்லை.' },
	rotate: { en: 'Rotate QR', ta: 'QR-ஐ மாற்று' },
	rotateHelp: {
		en: 'Makes a new QR. Old images and printed cards stop working at once.',
		ta: 'புதிய QR உருவாக்கும். பழைய படங்களும் அச்சிட்ட அட்டைகளும் உடனே வேலை செய்யாது.'
	},
	disable: { en: 'Turn off', ta: 'நிறுத்து' },
	enable: { en: 'Turn on with a new QR', ta: 'புதிய QR உடன் இயக்கு' },
	disabled: {
		en: 'The card is off. Its QR shows nothing.',
		ta: 'அட்டை நிறுத்தப்பட்டுள்ளது. அதன் QR எதையும் காட்டாது.'
	},
	qrOnce: {
		en: 'Save the image or PDF now: for safety the QR is shown only once. To get it again, rotate the QR.',
		ta: 'படத்தையோ PDF-ஐயோ இப்போதே சேமிக்கவும்: பாதுகாப்புக்காக QR ஒரு முறை மட்டுமே காட்டப்படும். மீண்டும் பெற QR-ஐ மாற்றவும்.'
	},
	lockScreen: { en: 'Lock-screen image', ta: 'பூட்டுத் திரைப் படம்' },
	walletPdf: { en: 'Wallet card PDF', ta: 'பணப்பை அட்டை PDF' },
	openCard: { en: 'Open card', ta: 'அட்டையைத் திற' },
	snapshotFrom: { en: 'Card shows records as of', ta: 'அட்டையில் உள்ள பதிவுகள் இந்த நேரம் வரை' },
	views: { en: 'Recent views', ta: 'சமீபத்திய பார்வைகள்' },
	noViews: { en: 'Not opened yet.', ta: 'இன்னும் திறக்கப்படவில்லை.' },
	ownerOnly: {
		en: 'Only the owner can change the emergency card.',
		ta: 'உரிமையாளர் மட்டுமே அவசர அட்டையை மாற்ற முடியும்.'
	},

	eTitle: { en: 'Emergency card', ta: 'அவசர அட்டை' },
	eNoPin: {
		en: 'Shared by the family for emergencies. The family is told when this card is opened.',
		ta: 'அவசரத்திற்காகக் குடும்பம் பகிர்ந்தது. இந்த அட்டை திறக்கப்படும்போது குடும்பத்திற்குத் தெரிவிக்கப்படும்.'
	},
	eCall: { en: 'Call', ta: 'அழை' },
	eAsOf: { en: 'Records as of', ta: 'பதிவுகள் இந்த நேரம் வரை' },
	eNotAvailable: { en: 'This card is not available', ta: 'இந்த அட்டை கிடைக்கவில்லை' },
	eNotAvailableHelp: {
		en: 'The link may have been replaced or turned off by the family.',
		ta: 'இணைப்பு குடும்பத்தால் மாற்றப்பட்டிருக்கலாம் அல்லது நிறுத்தப்பட்டிருக்கலாம்.'
	},
	eTooMany: {
		en: 'Too many requests. Wait a minute and try again.',
		ta: 'அதிகமான கோரிக்கைகள். ஒரு நிமிடம் காத்திருந்து மீண்டும் முயற்சிக்கவும்.'
	}
} satisfies Dict;
