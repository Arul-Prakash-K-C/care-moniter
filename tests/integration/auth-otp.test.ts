import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';

// Exercises the real Better Auth phone-number plugin against PGlite through its HTTP handler,
// pinning the demo-code override in auth/index.ts to the plugin's stored OTP format.
vi.stubEnv('DATABASE_URL', 'pglite:memory');
vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');
vi.stubEnv('BETTER_AUTH_URL', 'http://localhost');
vi.stubEnv('DEMO_MODE', 'true');

let db: Database;
let auth: Awaited<typeof import('$lib/server/auth')>;

function post(path: string, body: unknown) {
	return auth.getAuth().handler(
		new Request(`http://localhost/api/auth${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://localhost' },
			body: JSON.stringify(body)
		})
	);
}

beforeAll(async () => {
	db = await createTestDb();
	auth = await import('$lib/server/auth');
});

describe('phone OTP sign-in', () => {
	it('signs up a demo phone on first verification with the fixed demo code', async () => {
		const phone = '+919000000001';
		expect((await post('/phone-number/send-otp', { phoneNumber: phone })).status).toBe(200);
		const wrong = await post('/phone-number/verify', { phoneNumber: phone, code: '000000' });
		expect(wrong.status).toBe(400);
		const ok = await post('/phone-number/verify', { phoneNumber: phone, code: auth.DEMO_OTP });
		expect(ok.status).toBe(200);
		expect(ok.headers.get('set-cookie')).toContain('session_token');
		const [row] = await db.select().from(user).where(eq(user.phoneNumber, phone));
		expect(row).toMatchObject({
			phoneNumberVerified: true,
			email: auth.placeholderEmail(phone)
		});
	});

	it('signs in any valid phone (not only the seeded ones) with the demo code in DEMO_MODE', async () => {
		const phone = '+919876543210';
		expect((await post('/phone-number/send-otp', { phoneNumber: phone })).status).toBe(200);
		const ok = await post('/phone-number/verify', { phoneNumber: phone, code: auth.DEMO_OTP });
		expect(ok.status).toBe(200);
		expect(ok.headers.get('set-cookie')).toContain('session_token');
		const [row] = await db.select().from(user).where(eq(user.phoneNumber, phone));
		expect(row.phoneNumberVerified).toBe(true);
	});

	it('keeps the attempt limit for the demo code', async () => {
		const phone = '+919812345678';
		expect((await post('/phone-number/send-otp', { phoneNumber: phone })).status).toBe(200);
		for (let attempt = 0; attempt < 5; attempt += 1)
			expect(
				(await post('/phone-number/verify', { phoneNumber: phone, code: '000000' })).status
			).not.toBe(200);
		const blocked = await post('/phone-number/verify', { phoneNumber: phone, code: auth.DEMO_OTP });
		expect(blocked.status).not.toBe(200);
	});

	it.each(['98765', '9876543210', '+9198765432101', '+442079460958', '+91 98765 43210', 'abc'])(
		'refuses %s (only +91 and 10 digits is accepted)',
		async (phoneNumber) => {
			const res = await post('/phone-number/send-otp', { phoneNumber });
			expect(res.status).toBe(400);
		}
	);
});

describe('requireRecentVerification', () => {
	it('accepts a session from an OTP check in the last 10 minutes and refuses older ones', () => {
		const now = new Date('2026-12-05T10:00:00Z');
		const recent = fakeEvent({
			user: { id: 'u' },
			sessionCreatedAt: new Date(now.getTime() - 9 * 60e3)
		});
		const stale = fakeEvent({
			user: { id: 'u' },
			sessionCreatedAt: new Date(now.getTime() - 11 * 60e3)
		});
		expect(() => auth.requireRecentVerification(recent, now)).not.toThrow();
		expect(() => auth.requireRecentVerification(stale, now)).toThrow(
			expect.objectContaining({ details: { reason: 'reverify' } })
		);
		expect(() => auth.requireRecentVerification(fakeEvent(), now)).toThrow(
			expect.objectContaining({ status: 401 })
		);
	});
});
