import type { Dict } from './index';

// Caregiver strings for /app/share (Tamil drafted for the demo; review before release), and the
// clinician view on /s/[token] (English; the brief itself follows the clinician's language toggle).
export const share = {
	title: { en: 'Share with a clinician', ta: 'மருத்துவருடன் பகிர்' },
	intro: {
		en: 'Create a link and PIN for a doctor. They see the emergency brief as it is now, and nothing after it.',
		ta: 'மருத்துவருக்கு ஒரு இணைப்பும் PIN-உம் உருவாக்குங்கள். அவர்கள் இப்போதைய அவசர சுருக்கத்தை மட்டுமே பார்ப்பார்கள்.'
	},
	newShare: { en: 'New share', ta: 'புதிய பகிர்வு' },
	label: { en: 'Label (where it is going)', ta: 'குறிப்பு (எங்கு அனுப்புகிறீர்கள்)' },
	labelHint: { en: 'For example: Hospital E ER', ta: 'எ.கா.: மருத்துவமனை E அவசர பிரிவு' },
	scope: { en: 'What to share', ta: 'எதைப் பகிர வேண்டும்' },
	scopeBrief: { en: 'Emergency brief only', ta: 'அவசர சுருக்கம் மட்டும்' },
	scopeDocs: {
		en: 'Brief and the source pages it cites',
		ta: 'சுருக்கமும் அது குறிப்பிடும் மூலப் பக்கங்களும்'
	},
	scopeDocsOwnerOnly: {
		en: 'Only the owner can share source pages.',
		ta: 'மூலப் பக்கங்களை உரிமையாளர் மட்டுமே பகிர முடியும்.'
	},
	expiry: { en: 'Link works for', ta: 'இணைப்பு செல்லுபடியாகும் காலம்' },
	expiry4h: { en: '4 hours', ta: '4 மணி நேரம்' },
	expiry24h: { en: '24 hours', ta: '24 மணி நேரம்' },
	expiry7d: { en: '7 days', ta: '7 நாட்கள்' },
	create: { en: 'Create link', ta: 'இணைப்பை உருவாக்கு' },
	creating: { en: 'Creating link…', ta: 'இணைப்பு உருவாகிறது…' },
	createdTitle: { en: 'Link ready', ta: 'இணைப்பு தயார்' },
	createdHint: {
		en: 'Show this QR code or send the link. Tell the doctor the PIN separately. The PIN is shown only once.',
		ta: 'இந்த QR குறியீட்டைக் காட்டுங்கள் அல்லது இணைப்பை அனுப்புங்கள். PIN-ஐ தனியாகச் சொல்லுங்கள். PIN ஒருமுறை மட்டுமே காட்டப்படும்.'
	},
	pin: { en: 'PIN', ta: 'PIN' },
	copyLink: { en: 'Copy link', ta: 'இணைப்பை நகலெடு' },
	copied: { en: 'Link copied', ta: 'இணைப்பு நகலெடுக்கப்பட்டது' },
	copyFailed: {
		en: 'Could not copy. Select the link and copy it.',
		ta: 'நகலெடுக்க முடியவில்லை. இணைப்பைத் தேர்ந்தெடுத்து நகலெடுக்கவும்.'
	},
	done: { en: 'Done', ta: 'முடிந்தது' },
	expiresAt: { en: 'Expires', ta: 'காலாவதி' },
	shares: { en: 'Your shares', ta: 'உங்கள் பகிர்வுகள்' },
	noShares: { en: 'No shares yet.', ta: 'இன்னும் பகிர்வுகள் இல்லை.' },
	untitled: { en: 'Untitled share', ta: 'பெயரில்லா பகிர்வு' },
	statusActive: { en: 'Active', ta: 'செயலில்' },
	statusExpired: { en: 'Expired', ta: 'காலாவதியானது' },
	statusRevoked: { en: 'Revoked', ta: 'ரத்து செய்யப்பட்டது' },
	statusLocked: { en: 'Locked (wrong PINs)', ta: 'பூட்டப்பட்டது (தவறான PIN)' },
	revoke: { en: 'Revoke', ta: 'ரத்து செய்' },
	revoking: { en: 'Revoking…', ta: 'ரத்து செய்கிறது…' },
	revokeConfirm: {
		en: 'Revoke this link? The doctor will no longer be able to open it.',
		ta: 'இந்த இணைப்பை ரத்து செய்யவா? மருத்துவரால் இனி திறக்க முடியாது.'
	},
	accessLog: { en: 'Access log', ta: 'அணுகல் பதிவு' },
	noAccess: { en: 'Not opened yet.', ta: 'இன்னும் திறக்கப்படவில்லை.' },
	event_opened: { en: 'Opened', ta: 'திறக்கப்பட்டது' },
	event_pin_failed: { en: 'Wrong PIN', ta: 'தவறான PIN' },
	event_source_viewed: { en: 'Source page viewed', ta: 'மூலப் பக்கம் பார்க்கப்பட்டது' },
	event_note_added: { en: 'Note sent back', ta: 'குறிப்பு அனுப்பப்பட்டது' },
	event_locked: { en: 'Locked after 5 wrong PINs', ta: '5 தவறான PIN-களுக்குப் பின் பூட்டப்பட்டது' },
	event_reviewed: { en: 'Marked reviewed', ta: 'பார்வையிட்டதாகக் குறிக்கப்பட்டது' },
	alerts: { en: 'Alerts', ta: 'எச்சரிக்கைகள்' },
	noAlerts: { en: 'No alerts.', ta: 'எச்சரிக்கைகள் இல்லை.' },
	markRead: { en: 'Mark all read', ta: 'அனைத்தையும் படித்ததாகக் குறி' },
	marking: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	unread: { en: 'New', ta: 'புதியது' },
	actionFailed: {
		en: 'That did not work. Check your connection and try again.',
		ta: 'அது வேலை செய்யவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.'
	}
} satisfies Dict;

export const clinician = {
	title: { en: 'Emergency Visit Brief', ta: 'அவசர வருகை சுருக்கம்' },
	enterPin: { en: 'Enter the 4-digit PIN', ta: '4 இலக்க PIN-ஐ உள்ளிடவும்' },
	pinHint: {
		en: 'The family will tell you the PIN.',
		ta: 'குடும்பத்தினர் PIN-ஐ உங்களுக்குச் சொல்வார்கள்.'
	},
	open: { en: 'Open brief', ta: 'சுருக்கத்தைத் திற' },
	checking: { en: 'Checking…', ta: 'சரிபார்க்கிறது…' },
	clear: { en: 'Clear', ta: 'அழி' },
	wrongPin: { en: 'Wrong PIN. {n} tries left.', ta: 'தவறான PIN. இன்னும் {n} முயற்சிகள்.' },
	invalidPin: { en: 'Enter all 4 digits.', ta: '4 இலக்கங்களையும் உள்ளிடவும்.' },
	locked: {
		en: 'Too many wrong PINs. This link is locked until {time}.',
		ta: 'பல தவறான PIN-கள். இந்த இணைப்பு {time} வரை பூட்டப்பட்டுள்ளது.'
	},
	rateLimited: {
		en: 'Too many attempts from this network. Please wait and try again.',
		ta: 'இந்த நெட்வொர்க்கிலிருந்து பல முயற்சிகள். சற்று காத்திருந்து முயலவும்.'
	},
	sessionEnded: {
		en: 'Your session ended. Enter the PIN again.',
		ta: 'உங்கள் அமர்வு முடிந்தது. PIN-ஐ மீண்டும் உள்ளிடவும்.'
	},
	frozen: {
		en: 'This is a copy frozen when the family created the link on {date}.',
		ta: 'குடும்பத்தினர் {date} அன்று இணைப்பை உருவாக்கியபோது நிலைநிறுத்தப்பட்ட நகல் இது.'
	},
	markReviewed: { en: 'Mark reviewed', ta: 'பார்வையிட்டதாகக் குறி' },
	reviewed: { en: 'Marked reviewed. Thank you.', ta: 'பார்வையிட்டதாகக் குறிக்கப்பட்டது. நன்றி.' },
	saving: { en: 'Saving…', ta: 'சேமிக்கிறது…' },
	noteTitle: { en: 'Add a note for the family', ta: 'குடும்பத்தினருக்கு ஒரு குறிப்பு' },
	noteText: { en: 'Note (up to 1000 characters)', ta: 'குறிப்பு (1000 எழுத்துகள் வரை)' },
	noteAuthor: { en: 'Your role (optional)', ta: 'உங்கள் பணி (விருப்பம்)' },
	noteAuthorHint: { en: 'For example: ER doctor', ta: 'எ.கா.: அவசர பிரிவு மருத்துவர்' },
	noteFile: {
		en: 'Attach a file (optional: PDF or photo, up to 10 MB)',
		ta: 'கோப்பை இணைக்கவும் (விருப்பம்: PDF அல்லது படம், 10 MB வரை)'
	},
	sendNote: { en: 'Send note', ta: 'குறிப்பை அனுப்பு' },
	sending: { en: 'Sending…', ta: 'அனுப்புகிறது…' },
	noteSent: {
		en: 'Note sent. The family will see it in CareThread.',
		ta: 'குறிப்பு அனுப்பப்பட்டது. குடும்பத்தினர் CareThread-இல் பார்ப்பார்கள்.'
	},
	actionFailed: {
		en: 'That did not work. Check your connection and try again.',
		ta: 'அது வேலை செய்யவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.'
	},
	goneTitle: { en: 'This link has expired', ta: 'இந்த இணைப்பு காலாவதியானது' },
	goneText: {
		en: 'Ask the family for a new link if you still need the brief.',
		ta: 'இன்னும் சுருக்கம் தேவைப்பட்டால் குடும்பத்தினரிடம் புதிய இணைப்பைக் கேளுங்கள்.'
	},
	missingTitle: { en: 'Link not found', ta: 'இணைப்பு கிடைக்கவில்லை' },
	missingText: {
		en: 'Check that the whole link was copied.',
		ta: 'முழு இணைப்பும் நகலெடுக்கப்பட்டதா எனச் சரிபார்க்கவும்.'
	}
} satisfies Dict;
