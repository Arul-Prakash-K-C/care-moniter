/** Only same-app paths are allowed as a post-sign-in destination (no open redirects). */
export function safeNext(value: string | null | undefined, fallback = '/app') {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
		return fallback;
	// Browsers drop tabs and newlines inside URLs, so "/\t/evil.example" would become "//evil…".
	for (const char of value) {
		const code = char.charCodeAt(0);
		if (code < 0x20 || code === 0x7f) return fallback;
	}
	const base = 'http://same.invalid';
	let url: URL;
	try {
		url = new URL(value, base);
	} catch {
		return fallback;
	}
	if (url.origin !== base || url.pathname.startsWith('//')) return fallback;
	return value;
}

/** The server's message for a phone number that toE164 refuses (Tamil copies live in i18n). */
export const PHONE_ERROR = 'Enter a 10-digit mobile number, or +91 followed by 10 digits.';

/**
 * The only phone rule in CareThread (sign-in, invites, patient consent OTP, emergency contacts):
 * exactly 10 digits, or +91 followed by exactly 10 digits. Spaces and dashes are ignored; any
 * other character, country code or length is refused. Returns `+91XXXXXXXXXX` or null.
 */
export function toE164(input: string) {
	const match = /^(?:\+91)?(\d{10})$/.exec(input.trim().replace(/[\s-]/g, ''));
	return match ? `+91${match[1]}` : null;
}
