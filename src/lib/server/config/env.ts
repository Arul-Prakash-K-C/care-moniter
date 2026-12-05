import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { z } from 'zod';

const optionalString = z.preprocess(
	(value) => (value === '' ? undefined : value),
	z.string().optional()
);
const optionalUrl = z.preprocess(
	(value) => (value === '' ? undefined : value),
	z.string().url().optional()
);
/** 'true' or 'false'; unset or empty (as in .env.example) means false. */
const flag = z.preprocess(
	(value) => (value === '' ? undefined : value),
	z.enum(['true', 'false']).default('false')
);
/** `CareThread <codes@example.com>` or a bare address. */
const emailFrom = /^(?:[^<>]*<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/;

type ChannelFields = {
	RESEND_API_KEY?: string;
	EMAIL_FROM?: string;
	META_GRAPH_API_BASE_URL?: string;
	META_GRAPH_API_VERSION?: string;
	META_WHATSAPP_ACCESS_TOKEN?: string;
	META_WHATSAPP_WABA_ID?: string;
	META_WHATSAPP_PHONE_NUMBER_ID?: string;
};

function resendConfigured(value: ChannelFields) {
	return Boolean(value.RESEND_API_KEY && value.EMAIL_FROM);
}

function whatsAppConfigured(value: ChannelFields) {
	return Boolean(
		value.META_GRAPH_API_BASE_URL &&
		value.META_GRAPH_API_VERSION &&
		value.META_WHATSAPP_ACCESS_TOKEN &&
		value.META_WHATSAPP_WABA_ID &&
		value.META_WHATSAPP_PHONE_NUMBER_ID
	);
}

export const serverEnvSchema = z
	.object({
		NODE_ENV: optionalString,
		/** postgres://… (Neon) in production; `pglite:memory` or `pglite:./.data/db` locally. */
		DATABASE_URL: optionalString,
		BETTER_AUTH_SECRET: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.string().min(32).optional()
		),
		BETTER_AUTH_URL: z.string().url().default('http://localhost:5173'),
		PUBLIC_APP_URL: z.string().url().default('http://localhost:5173'),
		STORAGE_ENDPOINT: optionalUrl,
		STORAGE_REGION: optionalString,
		STORAGE_BUCKET: optionalString,
		STORAGE_ACCESS_KEY_ID: optionalString,
		STORAGE_SECRET_ACCESS_KEY: optionalString,
		STORAGE_FORCE_PATH_STYLE: flag,
		DOCUMENT_INTELLIGENCE_PROVIDER: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.enum(['gemini', 'unavailable']).default('unavailable')
		),
		DOCUMENT_INTELLIGENCE_MODEL: optionalString,
		GEMINI_API_KEY: optionalString,
		SARVAM_API_KEY: optionalString,
		META_GRAPH_API_BASE_URL: optionalUrl,
		META_GRAPH_API_VERSION: optionalString,
		META_WHATSAPP_ACCESS_TOKEN: optionalString,
		META_WHATSAPP_WABA_ID: optionalString,
		META_WHATSAPP_PHONE_NUMBER_ID: optionalString,
		META_WHATSAPP_OTP_TEMPLATE: optionalString,
		META_WHATSAPP_ALERT_TEMPLATE: optionalString,
		META_WHATSAPP_TEMPLATE_LANGUAGE: optionalString.default('en'),
		/** Resend (https://resend.com) for email sign-in codes and alerts. Set both or neither. */
		RESEND_API_KEY: optionalString,
		EMAIL_FROM: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.string().trim().regex(emailFrom).optional()
		),
		DEMO_MODE: flag,
		/** true: a production build may run with DEMO_MODE=true (a synthetic-data demo deployment). */
		ALLOW_DEMO_DEPLOYMENT: flag,
		PROCESS_INLINE: z.enum(['true', 'false']).default('true'),
		CRON_SECRET: optionalString
	})
	.superRefine((value, ctx) => {
		const fail = (path: string, message: string) =>
			ctx.addIssue({ code: 'custom', path: [path], message });
		if (Boolean(value.RESEND_API_KEY) !== Boolean(value.EMAIL_FROM))
			fail(
				value.RESEND_API_KEY ? 'EMAIL_FROM' : 'RESEND_API_KEY',
				'Set RESEND_API_KEY and EMAIL_FROM together.'
			);
		if (value.NODE_ENV !== 'production') return;
		if (!value.DATABASE_URL || value.DATABASE_URL.startsWith('pglite:'))
			fail('DATABASE_URL', 'A Postgres DATABASE_URL is required in production.');
		if (!value.BETTER_AUTH_SECRET) fail('BETTER_AUTH_SECRET', 'Required in production.');
		for (const name of [
			'STORAGE_BUCKET',
			'STORAGE_ACCESS_KEY_ID',
			'STORAGE_SECRET_ACCESS_KEY'
		] as const)
			if (!value[name]) fail(name, 'Required in production.');
		const demoDeployment = value.DEMO_MODE === 'true' && value.ALLOW_DEMO_DEPLOYMENT === 'true';
		if (value.DEMO_MODE === 'true' && !demoDeployment)
			fail(
				'DEMO_MODE',
				'DEMO_MODE must be false in production (set ALLOW_DEMO_DEPLOYMENT=true only for a synthetic-data demo deployment).'
			);
		// Without a channel nobody could sign in; a demo deployment signs everyone in with the demo code.
		if (
			!demoDeployment &&
			!resendConfigured(value) &&
			!(whatsAppConfigured(value) && value.META_WHATSAPP_OTP_TEMPLATE)
		)
			fail(
				'RESEND_API_KEY',
				'Production needs a sign-in channel: set RESEND_API_KEY and EMAIL_FROM, or the META_WHATSAPP_* variables including META_WHATSAPP_OTP_TEMPLATE.'
			);
	});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | undefined;

/** Throws with variable names only (never values) when the configuration is invalid. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
	const result = serverEnvSchema.safeParse(source);
	if (!result.success) {
		// Our own (custom) messages carry no values, so they are safe to include.
		const names = [
			...new Set(
				result.error.issues.map((issue) =>
					issue.code === 'custom'
						? `${issue.path.join('.')} (${issue.message})`
						: issue.path.join('.')
				)
			)
		];
		throw new Error(`Invalid server configuration: ${names.join(', ')}.`);
	}
	return result.data;
}

export function getServerEnv(): ServerEnv {
	return (cachedEnv ??= // PUBLIC_* variables (PUBLIC_APP_URL) are only in the public env, never in the private one.
		parseServerEnv({ ...publicEnv, ...env, NODE_ENV: process.env.NODE_ENV }));
}

export function isDemoMode() {
	return getServerEnv().DEMO_MODE === 'true';
}

export function hasWhatsAppConfiguration() {
	return whatsAppConfigured(getServerEnv());
}

export function hasResendConfiguration() {
	return resendConfigured(getServerEnv());
}
