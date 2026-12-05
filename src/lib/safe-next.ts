/** Only same-app paths are allowed as a post-sign-in destination (no open redirects). */
export function safeNext(value: string | null | undefined, fallback = '/app') {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
		return fallback;
	return value;
}

/** Indian numbers by default: 10 digits become +91…; anything starting with + is kept. */
export function toE164(input: string) {
	const trimmed = input.trim();
	const digits = trimmed.replace(/\D/g, '');
	const value = trimmed.startsWith('+')
		? `+${digits}`
		: digits.length === 10
			? `+91${digits}`
			: `+${digits}`;
	return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}
