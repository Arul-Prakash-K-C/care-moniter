import { describe, expect, it } from 'vitest';
import { safeNext } from '$lib/safe-next';

describe('safeNext open-redirect guard', () => {
	it('keeps a same-app path', () => {
		expect(safeNext('/app/brief')).toBe('/app/brief');
		expect(safeNext('/app/brief?tab=1#top')).toBe('/app/brief?tab=1#top');
	});

	it('refuses control characters that browsers strip (decoded /%09/evil.example)', () => {
		expect(safeNext(decodeURIComponent('/%09/evil.example'))).toBe('/app');
		expect(safeNext('/\n/evil.example')).toBe('/app');
		expect(safeNext('/app\u007f')).toBe('/app');
	});

	it('refuses protocol-relative and backslash paths', () => {
		expect(safeNext('//x')).toBe('/app');
		expect(safeNext('\\\\x')).toBe('/app');
		expect(safeNext('/\\x')).toBe('/app');
		expect(safeNext('https://evil.example')).toBe('/app');
	});
});
