import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { emailOTP, phoneNumber } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { error, type RequestEvent } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { getRequestEvent } from '$app/server';
import {
	getServerEnv,
	hasResendConfiguration,
	hasWhatsAppConfiguration,
	isDemoMode
} from '$lib/server/config/env';
import { getDb } from '$lib/server/db';
import { authSchema } from '$lib/server/db/schema/auth';
import { AppError } from '$lib/server/errors';
import { sendWhatsAppTemplate } from '$lib/server/integrations/meta-whatsapp';
import { sendEmail } from '$lib/server/integrations/resend';
import { safeLog } from '$lib/server/logging';
import { toE164 } from '$lib/safe-next';

export const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 30;
/** Export, delete and role changes need an OTP sign-in at most this long ago. */
export const RECENT_VERIFICATION_SECONDS = 10 * 60;
const OTP_EXPIRES_SECONDS = 5 * 60;

/**
 * The seeded synthetic family (Priya, Karthik, Lakshmi, Anitha, Meena). In DEMO_MODE every valid
 * phone accepts DEMO_OTP; this list is what the seed creates and what `--reset-demo` clears.
 */
export const DEMO_PHONES = [
	'+919000000001',
	'+919000000002',
	'+919000000003',
	'+919000000004',
	'+919000000005'
] as const;
export const DEMO_OTP = '246810';
/** Synthetic email accounts that accept DEMO_OTP when DEMO_MODE=true. Nothing is sent to them. */
export const DEMO_EMAILS = ['priya@example.com', 'karthik@example.com'] as const;

const PLACEHOLDER_DOMAIN = '@phone.carethread.invalid';

/** Non-deliverable placeholder: Better Auth requires an email for phone accounts; never sent to. */
export function placeholderEmail(phone: string) {
	return `${phone.replace(/\D/g, '')}${PLACEHOLDER_DOMAIN}`;
}

/** The user's own sign-in email, or null for a phone account's placeholder. */
export function realEmail(email: string | null | undefined) {
	return email && !email.endsWith(PLACEHOLDER_DOMAIN) ? email : null;
}

export function isDemoEmail(email: string) {
	return (DEMO_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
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
 * In DEMO_MODE every (valid) phone: the random code Better Auth just stored is replaced by DEMO_OTP
 * (stored as `<code>:<attempts>`, the plugin's own format), so expiry and attempt limits still
 * apply, and nothing is sent. tests/integration/auth-otp.test.ts pins this format.
 */
async function sendOtp(
	{ phoneNumber, code }: { phoneNumber: string; code: string },
	ctx?: unknown
) {
	if (isDemoMode()) {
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

const emailOtpIdentifier = (email: string) => `sign-in-otp-${email}`;

/**
 * Picks the email code before Better Auth stores it (`<code>:<attempts>`, so expiry and attempt
 * limits apply to the demo code too). Returning undefined keeps the plugin's random 6 digits.
 */
function emailOtpCode({ email }: { email: string }) {
	if (!realEmail(email))
		throw new APIError('BAD_REQUEST', { message: 'Enter a valid email address.' });
	if (isDemoMode() && isDemoEmail(email)) return DEMO_OTP;
	if (!hasResendConfiguration())
		throw new APIError('SERVICE_UNAVAILABLE', { message: 'Email sign-in is not configured.' });
	return undefined;
}

/**
 * Emails the sign-in code. Never logs the code or the address. Better Auth swallows errors
 * thrown here, so a failed send deletes the stored code instead and the `after` hook in
 * createAuth turns that into a 502 for the caller.
 */
async function sendEmailOtp(
	{ email, otp, type }: { email: string; otp: string; type: string },
	ctx?: unknown
) {
	if (type !== 'sign-in' || (isDemoMode() && isDemoEmail(email))) return;
	const result = await sendEmail({
		to: email,
		subject: 'Your CareThread sign-in code',
		text: [
			`Your CareThread sign-in code is ${otp}.`,
			`It is valid for ${OTP_EXPIRES_SECONDS / 60} minutes.`,
			'',
			'If you did not ask for this, ignore this email.'
		].join('\n')
	});
	if (result.ok) return;
	safeLog('warn', 'Email OTP delivery failed', { eventType: 'otp_delivery_failed' });
	await (ctx as OtpContext | undefined)?.context.internalAdapter.deleteVerificationByIdentifier(
		emailOtpIdentifier(email)
	);
}

/** After a sign-in code request: no stored code means sendEmailOtp could not deliver it. */
const reportEmailDeliveryFailure = createAuthMiddleware(async (ctx) => {
	if (ctx.path !== '/email-otp/send-verification-otp' || ctx.body?.type !== 'sign-in') return;
	if (isAPIError(ctx.context.returned)) return;
	const email = String(ctx.body.email ?? '').toLowerCase();
	if (await ctx.context.internalAdapter.findVerificationValue(emailOtpIdentifier(email))) return;
	throw new APIError('BAD_GATEWAY', {
		message: 'We could not send the code right now. Please try again.'
	});
});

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
		hooks: { after: reportEmailDeliveryFailure },
		plugins: [
			// Each plugin creates its own user on first verification (that is the sign-up).
			// shortcut: no account linking between phone and email, add Better Auth account linking when users ask
			emailOTP({
				otpLength: 6,
				expiresIn: OTP_EXPIRES_SECONDS,
				allowedAttempts: 5,
				// Same limit as the phone routes: 10 per minute per IP.
				rateLimit: { window: 60, max: 10 },
				generateOTP: emailOtpCode,
				sendVerificationOTP: sendEmailOtp
			}),
			phoneNumber({
				otpLength: 6,
				expiresIn: OTP_EXPIRES_SECONDS,
				allowedAttempts: 5,
				// Only the normalised form (+91 and 10 digits) is accepted; the client normalises first.
				phoneNumberValidator: (value) => toE164(value) === value,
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
