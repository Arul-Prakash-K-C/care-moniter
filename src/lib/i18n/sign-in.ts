import type { Dict } from './index';

// /sign-in strings. Tamil drafted for the demo; review before release.
export const signIn = {
	title: { en: 'Sign in', ta: 'உள்நுழை' },
	pageTitle: { en: 'Sign in · CareThread', ta: 'உள்நுழை · CareThread' },
	channel: { en: 'Sign in with', ta: 'இதன் மூலம் உள்நுழை' },
	phoneTab: { en: 'Phone', ta: 'கைபேசி' },
	emailTab: { en: 'Email', ta: 'மின்னஞ்சல்' },
	phoneHelp: {
		en: 'We will send a 6-digit code to your phone.',
		ta: 'உங்கள் கைபேசிக்கு 6 இலக்கக் குறியீட்டை அனுப்புவோம்.'
	},
	emailHelp: {
		en: 'We will email you a 6-digit code. No password needed.',
		ta: 'உங்களுக்கு 6 இலக்கக் குறியீட்டை மின்னஞ்சலில் அனுப்புவோம். கடவுச்சொல் தேவையில்லை.'
	},
	phoneLabel: { en: 'Mobile number', ta: 'கைபேசி எண்' },
	emailLabel: { en: 'Email address', ta: 'மின்னஞ்சல் முகவரி' },
	phoneInvalid: {
		en: 'Enter a mobile number, for example 98765 43210 or +91 98765 43210.',
		ta: 'கைபேசி எண்ணை உள்ளிடவும், எ.கா. 98765 43210 அல்லது +91 98765 43210.'
	},
	emailInvalid: {
		en: 'Enter an email address, for example name@example.com.',
		ta: 'மின்னஞ்சல் முகவரியை உள்ளிடவும், எ.கா. name@example.com.'
	},
	sendCode: { en: 'Send code', ta: 'குறியீட்டை அனுப்பு' },
	sending: { en: 'Sending code…', ta: 'குறியீடு அனுப்புகிறது…' },
	codeSentTo: {
		en: 'Enter the code we sent to {to}.',
		ta: '{to} க்கு அனுப்பிய குறியீட்டை உள்ளிடவும்.'
	},
	codeLabel: { en: '6-digit code', ta: '6 இலக்கக் குறியீடு' },
	codeInvalid: { en: 'Enter the 6-digit code.', ta: '6 இலக்கக் குறியீட்டை உள்ளிடவும்.' },
	verify: { en: 'Verify and continue', ta: 'சரிபார்த்துத் தொடர்' },
	checking: { en: 'Checking…', ta: 'சரிபார்க்கிறது…' },
	resend: { en: 'Resend code', ta: 'குறியீட்டை மீண்டும் அனுப்பு' },
	resent: { en: 'We sent a new code.', ta: 'புதிய குறியீட்டை அனுப்பினோம்.' },
	otherPhone: { en: 'Use a different number', ta: 'வேறு எண்ணைப் பயன்படுத்து' },
	otherEmail: { en: 'Use a different email', ta: 'வேறு மின்னஞ்சலைப் பயன்படுத்து' },
	wrongCode: {
		en: 'That code did not work. Check it and try again.',
		ta: 'அந்தக் குறியீடு வேலை செய்யவில்லை. சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
	},
	expired: {
		en: 'That code has expired. Ask for a new one.',
		ta: 'அந்தக் குறியீடு காலாவதியாகிவிட்டது. புதியதைக் கேளுங்கள்.'
	},
	tooManyAttempts: {
		en: 'Too many wrong codes. Ask for a new one.',
		ta: 'பல தவறான குறியீடுகள். புதியதைக் கேளுங்கள்.'
	},
	rateLimited: {
		en: 'Too many tries. Wait a minute and try again.',
		ta: 'பல முயற்சிகள். ஒரு நிமிடம் காத்திருந்து மீண்டும் முயற்சிக்கவும்.'
	},
	notConfigured: {
		en: 'Sign-in by this method is not available right now. Try the other one.',
		ta: 'இந்த முறையில் உள்நுழைவு இப்போது கிடைக்கவில்லை. மற்றொன்றை முயற்சிக்கவும்.'
	},
	sendFailed: {
		en: 'We could not send the code right now. Please try again.',
		ta: 'இப்போது குறியீட்டை அனுப்ப முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
	},
	genericError: {
		en: 'Something went wrong. Please try again.',
		ta: 'ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.'
	},
	networkError: {
		en: 'We could not reach CareThread. Check your connection and try again.',
		ta: 'CareThread ஐ அடைய முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
	},
	footer: {
		en: 'Demo build: all patient data is synthetic. CareThread does not give medical advice.',
		ta: 'டெமோ பதிப்பு: நோயாளர் தரவு அனைத்தும் செயற்கையானது. CareThread மருத்துவ ஆலோசனை வழங்காது.'
	}
} satisfies Dict;
