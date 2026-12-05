import type { Dict } from './index';

// Onboarding, circle, consent and settings. Tamil drafted for the demo; review before release.
export const circle = {
	// Onboarding
	onboardingTitle: { en: 'Set up your care circle', ta: 'உங்கள் பராமரிப்பு வட்டத்தை அமைக்கவும்' },
	onboardingIntro: {
		en: 'A care circle holds one person’s records and the family members who help with them.',
		ta: 'ஒரு பராமரிப்பு வட்டம் ஒருவரின் பதிவுகளையும் உதவும் குடும்பத்தினரையும் கொண்டிருக்கும்.'
	},
	stepOf: { en: 'Step {n} of 4', ta: 'படி {n} / 4' },
	stepCircle: { en: 'Create the circle', ta: 'வட்டத்தை உருவாக்கவும்' },
	stepPatient: { en: 'Patient profile', ta: 'நோயாளர் விவரம்' },
	stepConsent: { en: 'Record consent', ta: 'ஒப்புதலைப் பதிவு செய்யவும்' },
	stepInvite: { en: 'Invite family (optional)', ta: 'குடும்பத்தினரை அழைக்கவும் (விருப்பம்)' },
	circleName: { en: 'Circle name', ta: 'வட்டத்தின் பெயர்' },
	circleNameHint: { en: 'For example “Appa’s care”', ta: 'உதாரணம் “அப்பாவின் பராமரிப்பு”' },
	patientName: { en: 'Patient’s name', ta: 'நோயாளரின் பெயர்' },
	dateOfBirth: { en: 'Date of birth', ta: 'பிறந்த தேதி' },
	sex: { en: 'Sex', ta: 'பாலினம்' },
	sexMale: { en: 'Male', ta: 'ஆண்' },
	sexFemale: { en: 'Female', ta: 'பெண்' },
	sexOther: { en: 'Other', ta: 'மற்றவை' },
	notSaid: { en: 'Prefer not to say', ta: 'சொல்ல விரும்பவில்லை' },
	preferredLanguage: { en: 'Preferred language', ta: 'விருப்ப மொழி' },
	langTamil: { en: 'Tamil', ta: 'தமிழ்' },
	langEnglish: { en: 'English', ta: 'ஆங்கிலம்' },
	langOther: { en: 'Other', ta: 'மற்றவை' },
	bloodGroup: { en: 'Blood group (if known)', ta: 'இரத்த வகை (தெரிந்தால்)' },
	unknown: { en: 'Not known', ta: 'தெரியாது' },
	emergencyContact: { en: 'Emergency contact (optional)', ta: 'அவசர தொடர்பு (விருப்பம்)' },
	contactName: { en: 'Name', ta: 'பெயர்' },
	contactRelation: { en: 'Relation', ta: 'உறவு' },
	contactPhone: { en: 'Mobile number', ta: 'கைபேசி எண்' },
	phoneInvalid: {
		en: 'Enter a 10-digit mobile number, or +91 followed by 10 digits.',
		ta: '10 இலக்க கைபேசி எண்ணை, அல்லது +91 உடன் 10 இலக்கங்களை உள்ளிடவும்.'
	},
	createCircle: { en: 'Create circle', ta: 'வட்டத்தை உருவாக்கு' },
	creating: { en: 'Creating…', ta: 'உருவாக்குகிறது…' },
	optional: { en: 'optional', ta: 'விருப்பம்' },
	finish: { en: 'Go to home', ta: 'முகப்புக்குச் செல்' },
	skipForNow: { en: 'Skip for now', ta: 'இப்போது தவிர்' },

	// Consent
	consentTitle: { en: 'Consent', ta: 'ஒப்புதல்' },
	consentWhy: {
		en: 'Before any record is added, the patient (or their lawful guardian) must agree that CareThread may store and organise their health records for this family circle. Consent can be withdrawn at any time.',
		ta: 'எந்தப் பதிவும் சேர்க்கும் முன், இந்தக் குடும்ப வட்டத்திற்காக CareThread அவரின் உடல்நலப் பதிவுகளைச் சேமித்து ஒழுங்குபடுத்த நோயாளர் (அல்லது சட்டப்படி பாதுகாவலர்) ஒப்புக்கொள்ள வேண்டும். ஒப்புதலை எப்போது வேண்டுமானாலும் திரும்பப் பெறலாம்.'
	},
	methodPatient: { en: 'Patient confirms by code', ta: 'நோயாளர் குறியீட்டால் உறுதி செய்கிறார்' },
	methodGuardian: { en: 'Guardian declaration', ta: 'பாதுகாவலர் உறுதிமொழி' },
	patientPhone: { en: 'Patient’s own mobile number', ta: 'நோயாளரின் சொந்த கைபேசி எண்' },
	patientPhoneHint: {
		en: 'We send a 6-digit code to the patient’s phone. The patient reads it out or types it here.',
		ta: 'நோயாளரின் கைபேசிக்கு 6 இலக்க குறியீடு அனுப்புவோம். நோயாளர் அதைப் படித்துச் சொல்லலாம் அல்லது இங்கே உள்ளிடலாம்.'
	},
	sendCode: { en: 'Send code', ta: 'குறியீடு அனுப்பு' },
	sendingCode: { en: 'Sending code…', ta: 'குறியீடு அனுப்புகிறது…' },
	codeSentTo: { en: 'Code sent to {phone}.', ta: '{phone} க்கு குறியீடு அனுப்பப்பட்டது.' },
	demoCode: { en: 'Demo build: the code is 246810.', ta: 'டெமோ: குறியீடு 246810.' },
	code: { en: '6-digit code', ta: '6 இலக்க குறியீடு' },
	confirmConsent: { en: 'Confirm consent', ta: 'ஒப்புதலை உறுதி செய்' },
	checking: { en: 'Checking…', ta: 'சரிபார்க்கிறது…' },
	differentNumber: { en: 'Use a different number', ta: 'வேறு எண்ணைப் பயன்படுத்து' },
	guardianRelation: { en: 'Your relation to the patient', ta: 'நோயாளருடன் உங்கள் உறவு' },
	guardianRelationHint: {
		en: 'For example daughter, son, spouse',
		ta: 'உதாரணம் மகள், மகன், துணைவர்'
	},
	guardianDeclaration: {
		en: 'I declare that the patient cannot give consent themselves, that I am their lawful guardian or act for them as their family caregiver, and that I agree on their behalf to CareThread storing and organising their health records for this circle (policy v1).',
		ta: 'நோயாளர் தானே ஒப்புதல் அளிக்க இயலாது என்றும், நான் அவரின் சட்டப்படி பாதுகாவலர் அல்லது குடும்பப் பராமரிப்பாளராகச் செயல்படுகிறேன் என்றும், இந்த வட்டத்திற்காக CareThread அவரின் உடல்நலப் பதிவுகளைச் சேமித்து ஒழுங்குபடுத்த அவர் சார்பாக ஒப்புக்கொள்கிறேன் என்றும் உறுதியளிக்கிறேன் (கொள்கை v1).'
	},
	signDeclaration: { en: 'Sign declaration', ta: 'உறுதிமொழியில் கையொப்பமிடு' },
	saving: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	consentCurrent: { en: 'Current consent', ta: 'தற்போதைய ஒப்புதல்' },
	consentGranted: { en: 'Granted', ta: 'வழங்கப்பட்டது' },
	consentWithdrawn: { en: 'Withdrawn', ta: 'திரும்பப் பெறப்பட்டது' },
	consentNone: {
		en: 'No consent is recorded. Records cannot be shared until consent is recorded.',
		ta: 'ஒப்புதல் பதிவு செய்யப்படவில்லை. ஒப்புதல் பதிவு செய்யும் வரை பதிவுகளைப் பகிர இயலாது.'
	},
	consentBy: { en: 'By', ta: 'மூலம்' },
	byPatient: { en: 'Patient, confirmed by code', ta: 'நோயாளர், குறியீட்டால் உறுதி' },
	byGuardian: { en: 'Guardian declaration ({relation})', ta: 'பாதுகாவலர் உறுதிமொழி ({relation})' },
	grantedOn: { en: 'Granted', ta: 'வழங்கிய நாள்' },
	withdrawnOn: { en: 'Withdrawn', ta: 'திரும்பப் பெற்ற நாள்' },
	policy: { en: 'Policy', ta: 'கொள்கை' },
	history: { en: 'History', ta: 'வரலாறு' },
	withdraw: { en: 'Withdraw consent', ta: 'ஒப்புதலைத் திரும்பப் பெறு' },
	withdrawing: { en: 'Withdrawing…', ta: 'திரும்பப் பெறுகிறது…' },
	withdrawWarn: {
		en: 'Withdrawing stops all sharing at once: every clinician link is revoked and the emergency card is turned off. Records stay in the circle until you delete them in Settings.',
		ta: 'திரும்பப் பெற்றால் எல்லாப் பகிர்வும் உடனே நிற்கும்: ஒவ்வொரு மருத்துவர் இணைப்பும் ரத்து செய்யப்படும், அவசர அட்டை முடக்கப்படும். அமைப்புகளில் நீக்கும் வரை பதிவுகள் வட்டத்தில் இருக்கும்.'
	},
	withdrawDone: {
		en: 'Consent withdrawn. {n} link(s) revoked and the emergency card is off.',
		ta: 'ஒப்புதல் திரும்பப் பெறப்பட்டது. {n} இணைப்பு(கள்) ரத்து, அவசர அட்டை முடக்கப்பட்டது.'
	},
	consentRecorded: { en: 'Consent recorded.', ta: 'ஒப்புதல் பதிவு செய்யப்பட்டது.' },
	ownerOnlyConsent: {
		en: 'Only the circle owner can record or withdraw consent.',
		ta: 'வட்ட உரிமையாளர் மட்டுமே ஒப்புதலைப் பதிவு செய்ய அல்லது திரும்பப் பெற முடியும்.'
	},
	cancel: { en: 'Cancel', ta: 'ரத்து' },

	// Circle members
	circleTitle: { en: 'Care circle', ta: 'பராமரிப்பு வட்டம்' },
	members: { en: 'Members', ta: 'உறுப்பினர்கள்' },
	roleOwner: { en: 'Owner', ta: 'உரிமையாளர்' },
	roleContributor: { en: 'Contributor', ta: 'பங்களிப்பாளர்' },
	you: { en: 'You', ta: 'நீங்கள்' },
	pendingInvite: { en: 'Invited, not joined yet', ta: 'அழைக்கப்பட்டார், இன்னும் சேரவில்லை' },
	invitedOn: { en: 'Invited {date}', ta: '{date} அன்று அழைக்கப்பட்டார்' },
	inviteTitle: { en: 'Invite a family member', ta: 'குடும்ப உறுப்பினரை அழைக்கவும்' },
	inviteHelp: {
		en: 'They join as a contributor: they can add records, view them and make the emergency brief. They cannot check facts, share full records or change the circle.',
		ta: 'அவர் பங்களிப்பாளராகச் சேருவார்: பதிவுகளைச் சேர்க்க, பார்க்க, அவசரச் சுருக்கம் உருவாக்க முடியும். உண்மைகளைச் சரிபார்க்க, முழுப் பதிவுகளைப் பகிர அல்லது வட்டத்தை மாற்ற முடியாது.'
	},
	invitePhone: { en: 'Their mobile number', ta: 'அவரின் கைபேசி எண்' },
	inviteEmail: { en: 'Their email address', ta: 'அவரின் மின்னஞ்சல் முகவரி' },
	inviteBy: { en: 'Invite by', ta: 'அழைக்கும் வழி' },
	inviteByPhone: { en: 'Phone', ta: 'கைபேசி' },
	inviteByEmail: { en: 'Email', ta: 'மின்னஞ்சல்' },
	invitedEmail: {
		en: 'Invited. They join when they sign in with this email address.',
		ta: 'அழைக்கப்பட்டார். இந்த மின்னஞ்சல் முகவரியில் உள்நுழையும்போது சேருவார்.'
	},
	sendEmail: { en: 'Send the invite by email', ta: 'அழைப்பை மின்னஞ்சலில் அனுப்பு' },
	invite: { en: 'Invite', ta: 'அழை' },
	inviting: { en: 'Inviting…', ta: 'அழைக்கிறது…' },
	invited: {
		en: 'Invited. They join when they sign in with this number.',
		ta: 'அழைக்கப்பட்டார். இந்த எண்ணில் உள்நுழையும்போது சேருவார்.'
	},
	sendWhatsApp: { en: 'Send the invite on WhatsApp', ta: 'அழைப்பை WhatsApp இல் அனுப்பு' },
	remove: { en: 'Remove', ta: 'நீக்கு' },
	cancelInvite: { en: 'Cancel invite', ta: 'அழைப்பை ரத்து செய்' },
	removing: { en: 'Removing…', ta: 'நீக்குகிறது…' },
	removeConfirm: {
		en: 'They will lose access to this circle at once. Records they added stay.',
		ta: 'அவர் உடனே இந்த வட்டத்திற்கான அணுகலை இழப்பார். அவர் சேர்த்த பதிவுகள் இருக்கும்.'
	},
	ownerOnlyMembers: {
		en: 'Only the circle owner can invite or remove members.',
		ta: 'வட்ட உரிமையாளர் மட்டுமே உறுப்பினர்களை அழைக்க அல்லது நீக்க முடியும்.'
	},

	// Settings
	settingsTitle: { en: 'Settings', ta: 'அமைப்புகள்' },
	language: { en: 'Language', ta: 'மொழி' },
	languageHelp: { en: 'Language for your screens.', ta: 'உங்கள் திரைகளுக்கான மொழி.' },
	languageSaved: { en: 'Language saved.', ta: 'மொழி சேமிக்கப்பட்டது.' },
	exportTitle: { en: 'Export everything', ta: 'அனைத்தையும் ஏற்றுமதி செய்' },
	exportHelp: {
		en: 'A ZIP file with every original page, the emergency brief as PDF and all facts as JSON.',
		ta: 'ஒவ்வொரு மூலப் பக்கமும், PDF ஆக அவசரச் சுருக்கமும், JSON ஆக எல்லா உண்மைகளும் கொண்ட ZIP கோப்பு.'
	},
	exportButton: { en: 'Download ZIP', ta: 'ZIP பதிவிறக்கு' },
	exporting: { en: 'Preparing your ZIP…', ta: 'உங்கள் ZIP தயாராகிறது…' },
	exportDone: { en: 'Your download has started.', ta: 'உங்கள் பதிவிறக்கம் தொடங்கியது.' },
	deleteTitle: { en: 'Delete this circle', ta: 'இந்த வட்டத்தை நீக்கு' },
	deleteHelp: {
		en: 'Deletes every record, page, brief, link and member of this circle for good. Only a content-free activity log is kept. Export first if you want a copy.',
		ta: 'இந்த வட்டத்தின் ஒவ்வொரு பதிவு, பக்கம், சுருக்கம், இணைப்பு, உறுப்பினரையும் நிரந்தரமாக நீக்கும். உள்ளடக்கம் இல்லாத செயல்பாட்டுப் பதிவு மட்டும் வைக்கப்படும். நகல் வேண்டுமெனில் முதலில் ஏற்றுமதி செய்யவும்.'
	},
	deleteButton: { en: 'Delete circle', ta: 'வட்டத்தை நீக்கு' },
	deleteTypeConfirm: {
		en: 'Type DELETE to confirm',
		ta: 'உறுதி செய்ய DELETE என தட்டச்சு செய்யவும்'
	},
	deleting: { en: 'Deleting…', ta: 'நீக்குகிறது…' },
	ownerOnlyData: {
		en: 'Only the circle owner can export or delete the circle.',
		ta: 'வட்ட உரிமையாளர் மட்டுமே வட்டத்தை ஏற்றுமதி செய்ய அல்லது நீக்க முடியும்.'
	},
	reverifyTitle: { en: 'Confirm it is you', ta: 'நீங்கள்தான் என உறுதி செய்யவும்' },
	reverifyHelp: {
		en: 'For your safety, we send a new code to your phone before export, delete or member changes.',
		ta: 'உங்கள் பாதுகாப்பிற்காக, ஏற்றுமதி, நீக்குதல் அல்லது உறுப்பினர் மாற்றங்களுக்கு முன் உங்கள் கைபேசிக்குப் புதிய குறியீடு அனுப்புவோம்.'
	},
	reverifyHelpEmail: {
		en: 'For your safety, we send a new code to your email before export, delete or member changes.',
		ta: 'உங்கள் பாதுகாப்பிற்காக, ஏற்றுமதி, நீக்குதல் அல்லது உறுப்பினர் மாற்றங்களுக்கு முன் உங்கள் மின்னஞ்சலுக்குப் புதிய குறியீடு அனுப்புவோம்.'
	},
	verifyAndContinue: { en: 'Verify and continue', ta: 'சரிபார்த்துத் தொடர்' },
	verified: {
		en: 'Verified. Try again now.',
		ta: 'சரிபார்க்கப்பட்டது. இப்போது மீண்டும் முயற்சிக்கவும்.'
	},
	networkError: {
		en: 'We could not reach CareThread. Check your connection and try again.',
		ta: 'CareThread ஐ அணுக இயலவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
	},
	genericError: {
		en: 'Something went wrong. Please try again.',
		ta: 'ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.'
	}
} satisfies Dict;
