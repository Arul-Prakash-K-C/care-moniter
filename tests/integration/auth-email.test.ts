import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { user, verification } from '$lib/server/db/schema/auth';
import { careCircleMember } from '$lib/server/db/schema/care';
import { parseServerEnv } from '$lib/server/config/env';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { createCircle, createUser } from '../helpers/factories';

// Real Better Auth email-OTP plugin on PGlite through its HTTP handler; the Resend call is a
// stubbed global fetch. `env` is mutable so the last test can turn DEMO_MODE off.
const env: Record<string, string> = vi.hoisted(() => ({
	DATABASE_URL: 'pglite:memory',
	BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0123',
	BETTER_AUTH_URL: 'http://localhost',
	DEMO_MODE: 'true',
	RESEND_API_KEY: 're_test_key',
	EMAIL_FROM: 'CareThread <codes@example.com>'
}));
vi.mock('$env/dynamic/private', () => ({ env }));

const resend = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', resend);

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
const send = (email: string) =>
	post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
const verify = (email: string, otp: string) => post('/sign-in/email-otp', { email, otp });

/** The code from the last stubbed Resend request. */
function lastCode() {
	const init = resend.mock.calls.at(-1)![1];
	return /code is (\d{6})/.exec(JSON.parse(String(init.body)).text)![1];
}

beforeAll(async () => {
	db = await createTestDb();
	auth = await import('$lib/server/auth');
});

beforeEach(() => {
	resend.mockReset();
	resend.mockImplementation(async () => Response.json({ id: 'email_1' }));
});

describe('email OTP sign-up and sign-in', () => {
	it('creates the user on first verification and reuses it on the next sign-in', async () => {
		const email = 'New.Person@Example.org';
		expect((await send(email)).status).toBe(200);
		expect(resend).toHaveBeenCalledTimes(1);
		const [url, init] = resend.mock.calls[0];
		expect(url).toBe('https://api.resend.com/emails');
		const body = JSON.parse(String(init.body));
		expect(body.to).toEqual(['new.person@example.org']);
		expect(body.text).toContain('valid for 5 minutes');
		expect(body.text).toContain('If you did not ask for this, ignore this email.');
		const first = await verify(email, lastCode());
		expect(first.status).toBe(200);
		expect(first.headers.get('set-cookie')).toContain('session_token');
		const rows = await db.select().from(user).where(eq(user.email, 'new.person@example.org'));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ emailVerified: true, phoneNumber: null });

		expect((await send(email)).status).toBe(200);
		expect((await verify(email, lastCode())).status).toBe(200);
		const again = await db.select().from(user).where(eq(user.email, 'new.person@example.org'));
		expect(again.map((row) => row.id)).toEqual([rows[0].id]);
	});

	it('refuses a wrong code and an expired code', async () => {
		const email = 'codes@example.org';
		await send(email);
		const code = lastCode();
		expect((await verify(email, code === '000000' ? '111111' : '000000')).status).toBe(400);
		await db
			.update(verification)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(verification.identifier, `sign-in-otp-${email}`));
		const expired = await verify(email, code);
		expect(expired.status).toBe(400);
		expect(await expired.json()).toMatchObject({ code: 'OTP_EXPIRED' });
	});

	it('locks the code after 5 wrong attempts, even for the right code', async () => {
		const email = 'attempts@example.org';
		await send(email);
		const code = lastCode();
		const wrong = code === '000000' ? '111111' : '000000';
		for (let i = 0; i < 5; i++) expect((await verify(email, wrong)).status).toBe(400);
		expect((await verify(email, code)).status).toBe(403);
	});

	it('reports a failed send as 502 and leaves no usable code', async () => {
		resend.mockImplementation(async () => Response.json({}, { status: 500 }));
		const res = await send('down@example.org');
		expect(res.status).toBe(502);
		const rows = await db
			.select()
			.from(verification)
			.where(eq(verification.identifier, 'sign-in-otp-down@example.org'));
		expect(rows).toHaveLength(0);
	});

	it('refuses the placeholder addresses of phone accounts', async () => {
		const res = await send(auth.placeholderEmail('+919000000001'));
		expect(res.status).toBe(400);
		expect(resend).not.toHaveBeenCalled();
	});

	it('accepts the demo code for demo emails in DEMO_MODE and sends nothing', async () => {
		expect((await send('priya@example.com')).status).toBe(200);
		expect(resend).not.toHaveBeenCalled();
		expect((await verify('priya@example.com', auth.DEMO_OTP)).status).toBe(200);
	});
});

describe('email invites', () => {
	it('activates an email invite on first email sign-in as a contributor', async () => {
		const owner = await createUser(db);
		const circleId = (await createCircle(db, owner.id)).circle.id;
		const circleRoute = await import('../../src/routes/app/circle/+page.server');
		const onboarding = await import('../../src/routes/app/onboarding/+page.server');
		const invited = (await circleRoute.actions.invite(
			fakeEvent({ user: { id: owner.id }, formData: { email: 'Invitee@Example.org' } }) as never
		)) as { invited: boolean; mail: string };
		expect(invited.invited).toBe(true);
		expect(invited.mail).toMatch(/^mailto:invitee@example\.org\?/);
		const invite = (
			await db.select().from(careCircleMember).where(eq(careCircleMember.circleId, circleId))
		).find((row) => row.status === 'invited')!;
		expect(invite.invitedEmailHash).toMatch(/^[0-9a-f]{64}$/);
		expect(invite.invitedPhoneHash).toBeNull();

		await send('invitee@example.org');
		expect((await verify('invitee@example.org', lastCode())).status).toBe(200);
		const [invitee] = await db.select().from(user).where(eq(user.email, 'invitee@example.org'));
		let location: string | undefined;
		try {
			await onboarding.load(
				fakeEvent({ user: { id: invitee.id, email: 'invitee@example.org' } }) as never
			);
		} catch (err) {
			location = (err as { location?: string }).location;
		}
		expect(location).toBe('/app');
		const { getActiveMembership } = await import('$lib/server/care/access');
		expect(await getActiveMembership(db, invitee.id)).toEqual({ circleId, role: 'contributor' });
	});

	it('refuses a malformed email invite', async () => {
		const owner = await createUser(db);
		await createCircle(db, owner.id);
		const circleRoute = await import('../../src/routes/app/circle/+page.server');
		const result = (await circleRoute.actions.invite(
			fakeEvent({ user: { id: owner.id }, formData: { email: 'not-an-email' } }) as never
		)) as { status?: number };
		expect(result.status).toBe(400);
	});
});

describe('env rule', () => {
	const prod = {
		NODE_ENV: 'production',
		DATABASE_URL: 'postgres://u:p@host/db',
		BETTER_AUTH_SECRET: 'x'.repeat(32),
		STORAGE_BUCKET: 'b',
		STORAGE_ACCESS_KEY_ID: 'k',
		STORAGE_SECRET_ACCESS_KEY: 's'
	};
	it('refuses production without Resend or WhatsApp, and accepts either', () => {
		expect(() => parseServerEnv(prod)).toThrow(/RESEND_API_KEY \(Production needs a sign-in/);
		expect(() =>
			parseServerEnv({ ...prod, RESEND_API_KEY: 'k', EMAIL_FROM: 'a@example.com' })
		).not.toThrow();
		expect(() =>
			parseServerEnv({
				...prod,
				META_GRAPH_API_BASE_URL: 'https://graph.facebook.com',
				META_GRAPH_API_VERSION: 'v21.0',
				META_WHATSAPP_ACCESS_TOKEN: 't',
				META_WHATSAPP_WABA_ID: 'w',
				META_WHATSAPP_PHONE_NUMBER_ID: 'p',
				META_WHATSAPP_OTP_TEMPLATE: 'otp'
			})
		).not.toThrow();
	});
});

// Last: rebuilds auth with DEMO_MODE off.
describe('demo emails outside DEMO_MODE', () => {
	it('get a real (stubbed) email and the demo code fails', async () => {
		env.DEMO_MODE = 'false';
		vi.resetModules();
		delete (globalThis as { __carethread_auth__?: unknown }).__carethread_auth__;
		(await import('$lib/server/db')).setDbForTests(db);
		auth = await import('$lib/server/auth');
		expect((await send('karthik@example.com')).status).toBe(200);
		expect(resend).toHaveBeenCalledTimes(1);
		// A random code equal to the demo code (1 in a million) would make this check meaningless.
		if (lastCode() !== auth.DEMO_OTP)
			expect((await verify('karthik@example.com', auth.DEMO_OTP)).status).toBe(400);
	});
});
