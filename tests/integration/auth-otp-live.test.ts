import { beforeAll, expect, it, vi } from 'vitest';
import { createTestDb } from '../helpers/db';

// DEMO_MODE off and no WhatsApp: no phone (seeded demo numbers included) can get a code.
const env: Record<string, string> = vi.hoisted(() => ({
	DATABASE_URL: 'pglite:memory',
	BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0123',
	BETTER_AUTH_URL: 'http://localhost',
	DEMO_MODE: 'false'
}));
vi.mock('$env/dynamic/private', () => ({ env }));

let auth: Awaited<typeof import('$lib/server/auth')>;

beforeAll(async () => {
	await createTestDb();
	auth = await import('$lib/server/auth');
});

const sendOtp = (phoneNumber: string) =>
	auth.getAuth().handler(
		new Request('http://localhost/api/auth/phone-number/send-otp', {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://localhost' },
			body: JSON.stringify({ phoneNumber })
		})
	);

it.each(['+919876543210', '+919000000001'])(
	'answers 503 (OTP delivery not configured) for %s when DEMO_MODE is off',
	async (phone) => {
		const res = await sendOtp(phone);
		expect(res.status).toBe(503);
		expect(await res.text()).toContain('OTP delivery not configured');
	}
);

it('still refuses an invalid number with 400 before any delivery', async () => {
	expect((await sendOtp('12345')).status).toBe(400);
});
