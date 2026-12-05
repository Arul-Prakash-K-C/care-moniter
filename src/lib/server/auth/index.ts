import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { phoneNumber } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { error, type RequestEvent } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { getRequestEvent } from '$app/server';
import { getServerEnv, hasWhatsAppConfiguration, isDemoMode } from '$lib/server/config/env';
import { getDb } from '$lib/server/db';
import { authSchema } from '$lib/server/db/schema/auth';
import { AppError } from '$lib/server/errors';
import { sendWhatsAppTemplate } from '$lib/server/integrations/meta-whatsapp';
import { safeLog } from '$lib/server/logging';

export const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 30;
/** Export, delete and role changes need an OTP sign-in at most this long ago. */
export const RECENT_VERIFICATION_SECONDS = 10 * 60;
const OTP_EXPIRES_SECONDS = 5 * 60;

/** Seeded synthetic accounts (Priya, Karthik) that accept DEMO_OTP when DEMO_MODE=true. */
export const DEMO_PHONES = ['+919000000001', '+919000000002'] as const;
export const DEMO_OTP = '246810';

const e164 = /^\+[1-9]\d{7,14}$/;

/** Non-deliverable placeholder: Better Auth requires an email, CareThread never uses it. */
export function placeholderEmail(phone: string) {
	return `${phone.replace(/\D/g, '')}@phone.carethread.invalid`;
}

export function isDemoPhone(phone: string) {
	return (DEMO_PHONES as readonly string[]).includes(phone);
}

type OtpContext = {
	context: {
		internalAdapter: {
			deleteVerificationByIdentifier(identifier: string): Promise<unknown>;
			createVerificationValue(data: {
				identifier: string;
				value: string;
				expiresAt: Date;
			}): Promise<unknown>;
		};
	};
};

/**
 * Delivers the sign-in code. Never logs the code or the phone number.
 * Demo accounts in DEMO_MODE: the random code Better Auth just stored is replaced by DEMO_OTP
 * (stored as `<code>:<attempts>`, the plugin's own format), so expiry and attempt limits still
 * apply. tests/integration/auth-otp.test.ts pins this format.
 */
async function sendOtp(
	{ phoneNumber, code }: { phoneNumber: string; code: string },
	ctx?: unknown
) {
	if (isDemoMode() && isDemoPhone(phoneNumber)) {
		const adapter = (ctx as OtpContext | undefined)?.context.internalAdapter;
		if (!adapter)
			throw new APIError('INTERNAL_SERVER_ERROR', { message: 'OTP store unavailable.' });
		await adapter.deleteVerificationByIdentifier(phoneNumber);
		await adapter.createVerificationValue({
			identifier: phoneNumber,
			value: `${DEMO_OTP}:0`,
			expiresAt: new Date(Date.now() + OTP_EXPIRES_SECONDS * 1000)
		});
		return;
	}
	if (hasWhatsAppConfiguration()) {
		const result = await sendWhatsAppTemplate('otp', phoneNumber, [code]);
		if (result.ok) return;
		safeLog('warn', 'OTP delivery failed', { eventType: 'otp_delivery_failed' });
		throw new APIError('BAD_GATEWAY', {
			message: 'We could not send the code right now. Please try again.'
		});
	}
	throw new APIError('SERVICE_UNAVAILABLE', { message: 'OTP delivery not configured.' });
}

function createAuth() {
	const config = getServerEnv();
	if (!config.DATABASE_URL || !config.BETTER_AUTH_SECRET) {
		throw new Error('Better Auth requires DATABASE_URL and BETTER_AUTH_SECRET.');
	}

	return betterAuth({
		baseURL: config.BETTER_AUTH_URL,
		trustedOrigins: [
			config.PUBLIC_APP_URL,
			...(dev ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : [])
		],
		secret: config.BETTER_AUTH_SECRET,
		// Phone-number routes: 10 per minute per IP (plugin default). Database store so the limit
		// holds across serverless instances.
		rateLimit: { enabled: !dev, storage: 'database' },
		database: drizzleAdapter(getDb(), { provider: 'pg', schema: authSchema }),
		session: {
			expiresIn: SESSION_LIFETIME_SECONDS,
			// No cookie cache: every getSession() hits the database so a revoked session stops at once.
			cookieCache: { enabled: false }
		},
		plugins: [
			phoneNumber({
				otpLength: 6,
				expiresIn: OTP_EXPIRES_SECONDS,
				allowedAttempts: 5,
				phoneNumberValidator: (value) => e164.test(value),
				sendOTP: sendOtp,
				signUpOnVerification: {
					getTempEmail: placeholderEmail,
					getTempName: () => 'CareThread user'
				}
			}),
			sveltekitCookies(getRequestEvent)
		]
	});
}

const globalForAuth = globalThis as unknown as {
	__carethread_auth__?: ReturnType<typeof createAuth>;
};

/** Lazy construction keeps local UI/build commands usable without production secrets. */
export function getAuth() {
	return (globalForAuth.__carethread_auth__ ??= createAuth());
}

export type Auth = ReturnType<typeof getAuth>;

/**
 * Export, delete and role changes: the session must come from an OTP sign-in in the last
 * 10 minutes. Verifying a new code always creates a new session, so `session.createdAt` is the
 * time of the last OTP check. Throws AppError with `details.reason = 'reverify'` otherwise; the
 * caller shows the re-OTP step (send + verify a code on /sign-in?next=… or inline).
 */
export function requireRecentVerification(event: Pick<RequestEvent, 'locals'>, now = new Date()) {
	const session = event.locals.session;
	if (!event.locals.user || !session) throw error(401, 'Please sign in to continue.');
	if (now.getTime() - session.createdAt.getTime() > RECENT_VERIFICATION_SECONDS * 1000)
		throw new AppError('UNAUTHORIZED', 'Recent OTP verification required.', {
			safeMessage: 'For your safety, confirm it is you with a new code first.',
			details: { reason: 'reverify' }
		});
}
