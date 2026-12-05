import { describe, expect, it } from 'vitest';
import { sanitizeAuditMetadata } from '$lib/server/audit';
import { ageFrom } from '$lib/server/care/brief/build-brief';
import { can, capabilities } from '$lib/server/care/capabilities';
import { parseServerEnv } from '$lib/server/config/env';
import { validateUpload } from '$lib/server/files/validation';
import { getLang, t } from '$lib/i18n';
import { common } from '$lib/i18n/common';
import { safeNext, toE164 } from '$lib/safe-next';
import { careExtraction, emergencyBrief } from '$lib/types/care';

describe('capability matrix', () => {
	it('gives the owner everything and the contributor only upload, view, brief and notes', () => {
		for (const capability of capabilities) expect(can('owner', capability)).toBe(true);
		expect(capabilities.filter((c) => can('contributor', c))).toEqual([
			'document.upload',
			'record.view',
			'brief.create',
			'note.add'
		]);
	});

	it('lets a contributor share only the emergency brief', () => {
		expect(can('contributor', 'share.create', { shareScope: 'brief' })).toBe(true);
		expect(can('contributor', 'share.create', { shareScope: 'brief_and_documents' })).toBe(false);
		expect(can('contributor', 'share.revoke', { shareScope: 'brief' })).toBe(false);
	});
});

describe('sanitizeAuditMetadata', () => {
	it('keeps scalar identifiers and drops objects', () => {
		expect(sanitizeAuditMetadata({ pages: 3, scope: 'brief', ok: true, nested: { a: 1 } })).toEqual(
			{ pages: 3, scope: 'brief', ok: true }
		);
	});

	it.each(['phone', 'fileName', 'transcript', 'pin', 'otpCode', 'sourceQuote', 'medicine'])(
		'rejects the PHI-like key %s',
		(key) => expect(() => sanitizeAuditMetadata({ [key]: 'x' })).toThrow()
	);
});

describe('env validation', () => {
	const prod = {
		NODE_ENV: 'production',
		DATABASE_URL: 'postgres://u:p@host/db',
		BETTER_AUTH_SECRET: 'x'.repeat(32),
		STORAGE_BUCKET: 'b',
		STORAGE_ACCESS_KEY_ID: 'k',
		STORAGE_SECRET_ACCESS_KEY: 's',
		RESEND_API_KEY: 're_test',
		EMAIL_FROM: 'CareThread <codes@example.com>'
	};

	it('accepts a complete production configuration', () => {
		expect(parseServerEnv(prod).DEMO_MODE).toBe('false');
	});

	it.each([
		['DATABASE_URL', { DATABASE_URL: 'pglite:memory' }],
		['BETTER_AUTH_SECRET', { BETTER_AUTH_SECRET: undefined }],
		['STORAGE_BUCKET', { STORAGE_BUCKET: undefined }],
		['DEMO_MODE', { DEMO_MODE: 'true' }],
		['RESEND_API_KEY', { RESEND_API_KEY: undefined, EMAIL_FROM: undefined }],
		['EMAIL_FROM', { EMAIL_FROM: 'not an address' }]
	])('refuses production without a valid %s, naming only the variable', (name, patch) => {
		expect(() => parseServerEnv({ ...prod, ...patch })).toThrow(name);
	});

	it('refuses DEMO_MODE in production unless ALLOW_DEMO_DEPLOYMENT is also true', () => {
		expect(() => parseServerEnv({ ...prod, DEMO_MODE: 'true' })).toThrow('ALLOW_DEMO_DEPLOYMENT');
		expect(() =>
			parseServerEnv({ ...prod, DEMO_MODE: 'true', ALLOW_DEMO_DEPLOYMENT: 'false' })
		).toThrow('DEMO_MODE');
		expect(
			parseServerEnv({ ...prod, DEMO_MODE: 'true', ALLOW_DEMO_DEPLOYMENT: 'true' }).DEMO_MODE
		).toBe('true');
	});

	it('lets a demo deployment run without a message channel, but never without storage or Postgres', () => {
		const demo = {
			...prod,
			DEMO_MODE: 'true',
			ALLOW_DEMO_DEPLOYMENT: 'true',
			RESEND_API_KEY: undefined,
			EMAIL_FROM: undefined
		};
		expect(parseServerEnv(demo).ALLOW_DEMO_DEPLOYMENT).toBe('true');
		expect(() => parseServerEnv({ ...demo, STORAGE_BUCKET: undefined })).toThrow('STORAGE_BUCKET');
		expect(() => parseServerEnv({ ...demo, DATABASE_URL: 'pglite:memory' })).toThrow(
			'DATABASE_URL'
		);
		// ALLOW_DEMO_DEPLOYMENT alone does not turn demo mode on.
		expect(() => parseServerEnv({ ...demo, DEMO_MODE: 'false' })).toThrow('RESEND_API_KEY');
	});

	it('allows PGlite, no storage and demo mode outside production', () => {
		expect(parseServerEnv({ DATABASE_URL: 'pglite:memory', DEMO_MODE: 'true' }).DEMO_MODE).toBe(
			'true'
		);
	});
});

describe('safeNext and toE164', () => {
	it('allows only same-app paths', () => {
		expect(safeNext('/app/brief')).toBe('/app/brief');
		for (const bad of [null, '', 'https://evil.test', '//evil.test', '/\\evil.test'])
			expect(safeNext(bad)).toBe('/app');
	});

	it('accepts exactly 10 digits or +91 and 10 digits, ignoring spaces and dashes', () => {
		for (const ok of [
			'9876543210',
			'98765 43210',
			'98765-43210',
			' 987-654-3210 ',
			'+919876543210',
			'+91 98765 43210',
			'+91-98765-43210'
		])
			expect(toE164(ok)).toBe('+919876543210');
	});

	it('refuses other lengths, country codes and characters', () => {
		for (const bad of [
			'',
			'12345',
			'987654321',
			'98765432101',
			'09876543210',
			'919876543210',
			'+9198765432101',
			'+44 20 7946 0958',
			'+1 415 555 0100',
			'+91 98765 4321',
			'(98765) 43210',
			'98765.43210',
			'98765abcde',
			'+91+9876543210',
			'91+9876543210'
		])
			expect(toE164(bad)).toBeNull();
	});
});

describe('i18n', () => {
	it('falls back to English and reads the lang cookie', () => {
		expect(t(common, 'home', 'ta')).toBe('முகப்பு');
		expect(t(common, 'appName', 'en')).toBe('CareThread');
		expect(t({ only: { en: 'English only' } }, 'only', 'ta')).toBe('English only');
		expect(getLang({ cookies: { get: () => 'ta' } })).toBe('ta');
		expect(getLang({ cookies: { get: () => 'fr' } })).toBe('en');
	});
});

describe('ageFrom', () => {
	it('counts whole years, before and after the birthday', () => {
		expect(ageFrom('1962-04-10', new Date('2026-04-09T00:00:00Z'))).toBe(63);
		expect(ageFrom('1962-04-10', new Date('2026-04-10T00:00:00Z'))).toBe(64);
		expect(ageFrom(null)).toBeNull();
	});
});

describe('care contracts', () => {
	it('parses an extraction with an unreadable item and rejects a wrong value shape', () => {
		const ok = careExtraction.parse({
			documentType: 'prescription',
			documentDate: '2025-04-02',
			providerName: 'GP Clinic B',
			providerKind: 'clinic',
			language: 'en',
			facts: [
				{
					kind: 'medication',
					value: { name_as_written: 'Tab. Glimepiride', strength: '1 mg' },
					page: 1,
					sourceQuote: 'Tab. Glimepiride 1 mg',
					confidence: 0.9
				},
				{ kind: 'unreadable', value: { unreadable: true }, page: 1, sourceQuote: '', confidence: 0 }
			]
		});
		expect(ok.facts).toHaveLength(2);
		expect(() =>
			careExtraction.parse({
				documentType: 'prescription',
				facts: [{ kind: 'allergy', value: { text: 'x' }, page: 1, sourceQuote: '', confidence: 1 }]
			})
		).toThrow();
	});

	it('validates an empty emergency brief', () => {
		expect(() =>
			emergencyBrief.parse({
				header: {
					name: 'R.',
					age: null,
					sex: null,
					preferredLanguage: null,
					emergencyContacts: [],
					generatedAt: new Date().toISOString(),
					notice: 'n'
				},
				allergies: { status: 'none_recorded', confirmedAt: null, lines: [] },
				bloodThinning: [],
				conditions: [],
				otherMedicines: [],
				recentAdmissions: [],
				latestResults: [],
				baseline: [],
				tonight: { lastSeenNormalAt: null, lines: [] },
				gaps: []
			})
		).not.toThrow();
	});
});

describe('validateUpload', () => {
	const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);

	it('accepts a real PNG and refuses mismatched or spoofed files', async () => {
		await expect(
			validateUpload(new File([png], 'page.png', { type: 'image/png' }))
		).resolves.toMatchObject({
			mimeType: 'image/png'
		});
		await expect(
			validateUpload(new File([png], 'page.pdf', { type: 'image/png' }))
		).rejects.toThrow();
		await expect(
			validateUpload(new File([new Uint8Array(10)], 'page.png', { type: 'image/png' }))
		).rejects.toThrow();
	});
});
