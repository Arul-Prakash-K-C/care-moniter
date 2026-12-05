import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { type RequestEvent } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { recordAuditEvent } from '$lib/server/audit';
import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId, formValues } from '$lib/server/care/circles';
import { appSecret } from '$lib/server/care/members';
import { hit } from '$lib/server/care/rate-limit';
import { hasWhatsAppConfiguration, isDemoMode } from '$lib/server/config/env';
import { getDb, type Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import { careConsent, careEmergencyCard, careShare } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { sendWhatsAppTemplate } from '$lib/server/integrations/meta-whatsapp';
import { DEMO_OTP } from '$lib/server/auth';
import { toE164 } from '$lib/safe-next';

// Versioned consent, after SymphoCare's patient-portal/consent.ts: policy version, status,
// granted and withdrawn timestamps. A withdrawal keeps the row (history); granting again adds one.
export const CONSENT_POLICY_VERSION = 'v1';

export const CONSENT_OTP_COOKIE = 'ct_consent_otp';
const OTP_SECONDS = 5 * 60;

export async function getConsentHistory(db: Database, circleId: string) {
	return db
		.select({
			id: careConsent.id,
			subject: careConsent.subject,
			method: careConsent.method,
			status: careConsent.status,
			policyVersion: careConsent.policyVersion,
			guardianRelation: careConsent.guardianRelation,
			grantedAt: careConsent.grantedAt,
			withdrawnAt: careConsent.withdrawnAt
		})
		.from(careConsent)
		.where(eq(careConsent.circleId, circleId))
		.orderBy(desc(careConsent.grantedAt), desc(careConsent.createdAt));
}

/** The granted consent, or null (never recorded, or withdrawn). */
export async function getCurrentConsent(db: Database, circleId: string) {
	const [row] = await db
		.select()
		.from(careConsent)
		.where(and(eq(careConsent.circleId, circleId), eq(careConsent.status, 'granted')))
		.orderBy(desc(careConsent.grantedAt))
		.limit(1);
	return row ?? null;
}

/** For other areas: no upload or share without a granted consent. */
export async function hasGrantedConsent(db: Database, circleId: string) {
	return Boolean(await getCurrentConsent(db, circleId));
}

async function insertConsent(
	db: Database,
	values: {
		circleId: string;
		userId: string;
		subject: 'patient_self' | 'lawful_guardian';
		method: 'patient_otp' | 'guardian_declaration';
		guardianRelation?: string;
		requestId?: string;
	}
) {
	if (await getCurrentConsent(db, values.circleId))
		throw new AppError('CONFLICT', 'Consent is already recorded for this circle.');
	const [row] = await db
		.insert(careConsent)
		.values({
			circleId: values.circleId,
			subject: values.subject,
			method: values.method,
			guardianRelation: values.guardianRelation ?? null,
			policyVersion: CONSENT_POLICY_VERSION,
			status: 'granted',
			grantedByUserId: values.userId,
			grantedAt: new Date()
		})
		.returning();
	await recordAuditEvent(db, {
		action: 'consent.granted',
		actorId: values.userId,
		circleId: values.circleId,
		resourceType: 'care_consent',
		resourceId: row.id,
		requestId: values.requestId,
		metadata: { method: values.method, version: CONSENT_POLICY_VERSION }
	});
	return row;
}

export const guardianSchema = z.object({
	relation: z
		.string({ error: 'Enter your relation to the patient.' })
		.trim()
		.min(1, 'Enter your relation to the patient.')
		.max(60, 'Use 60 characters or fewer.'),
	declaration: z.literal('on', { error: 'Tick the declaration to continue.' })
});

export async function recordGuardianConsent(
	db: Database,
	input: { circleId: string; userId: string; relation: string; requestId?: string }
) {
	return insertConsent(db, {
		circleId: input.circleId,
		userId: input.userId,
		subject: 'lawful_guardian',
		method: 'guardian_declaration',
		guardianRelation: input.relation,
		requestId: input.requestId
	});
}

/**
 * Withdraws consent. In the same transaction every live share is revoked and the emergency card
 * is disabled, so nothing stays reachable without consent.
 */
export async function withdrawConsent(
	db: Database,
	input: { circleId: string; userId: string; requestId?: string }
) {
	const current = await getCurrentConsent(db, input.circleId);
	if (!current) throw new AppError('CONFLICT', 'There is no active consent to withdraw.');
	const now = new Date();
	const revoked = await db.transaction(async (tx) => {
		await tx
			.update(careConsent)
			.set({ status: 'withdrawn', withdrawnAt: now })
			.where(and(eq(careConsent.circleId, input.circleId), eq(careConsent.status, 'granted')));
		const shares = await tx
			.update(careShare)
			.set({ revokedAt: now })
			.where(and(eq(careShare.circleId, input.circleId), isNull(careShare.revokedAt)))
			.returning({ id: careShare.id });
		await tx
			.update(careEmergencyCard)
			.set({ enabled: false })
			.where(eq(careEmergencyCard.circleId, input.circleId));
		return shares.length;
	});
	await recordAuditEvent(db, {
		action: 'consent.withdrawn',
		actorId: input.userId,
		circleId: input.circleId,
		resourceType: 'care_consent',
		resourceId: current.id,
		requestId: input.requestId,
		metadata: { sharesRevoked: revoked, cardDisabled: true }
	});
	return { sharesRevoked: revoked };
}

// --- Patient OTP -------------------------------------------------------------------------
// The code goes to the patient's own phone and is typed on the caregiver's phone. Nothing is
// stored server-side: an HttpOnly cookie carries `expiry.mac`, where the MAC binds circle,
// caregiver, patient phone, code and expiry under the app secret. Attempts are rate limited.

function otpMac(
	parts: { circleId: string; userId: string; phone: string; code: string },
	exp: number
) {
	return createHmac('sha256', appSecret())
		.update(`consent-otp:${parts.circleId}:${parts.userId}:${parts.phone}:${parts.code}:${exp}`)
		.digest('hex');
}

/** Validates the patient phone and sends the code. Returns the cookie value to set. */
export async function startPatientOtp(
	db: Database,
	input: { circleId: string; userId: string; phone: string; now?: Date }
) {
	const phone = toE164(input.phone ?? '');
	if (!phone)
		throw new AppError(
			'VALIDATION_ERROR',
			"Enter the patient's mobile number, for example 98765 43210."
		);
	const [caller] = await db
		.select({ phone: user.phoneNumber })
		.from(user)
		.where(eq(user.id, input.userId))
		.limit(1);
	if (caller?.phone === phone)
		throw new AppError(
			'VALIDATION_ERROR',
			"Use the patient's own phone number, not yours. If the patient cannot confirm, use the guardian declaration."
		);
	if (await getCurrentConsent(db, input.circleId))
		throw new AppError('CONFLICT', 'Consent is already recorded for this circle.');
	const limit = await hit(db, `consent-otp-send:${input.circleId}`, 3, 600, input.now);
	if (!limit.allowed)
		throw new AppError('USAGE_LIMIT', 'Too many codes sent.', {
			safeMessage: 'Too many codes sent. Please wait 10 minutes and try again.'
		});

	let code: string;
	if (isDemoMode()) {
		// shortcut: in DEMO_MODE (never production) every patient phone gets the fixed demo code and no message is sent, use WhatsApp delivery for real patients.
		code = DEMO_OTP;
	} else if (hasWhatsAppConfiguration()) {
		code = String(randomInt(0, 1_000_000)).padStart(6, '0');
		const sent = await sendWhatsAppTemplate('otp', phone, [code]);
		if (!sent.ok)
			throw new AppError('INTEGRATION_FAILURE', 'Consent OTP delivery failed.', {
				safeMessage: 'We could not send the code right now. Please try again.'
			});
	} else {
		throw new AppError('INTEGRATION_FAILURE', 'OTP delivery not configured.', {
			safeMessage:
				'Codes cannot be sent yet. If the patient cannot confirm by code, use the guardian declaration.'
		});
	}
	const exp = (input.now ?? new Date()).getTime() + OTP_SECONDS * 1000;
	return { phone, cookie: `${exp}.${otpMac({ ...input, phone, code }, exp)}` };
}

/** Checks the code against the cookie and records `patient_self` consent. */
export async function completePatientOtp(
	db: Database,
	input: {
		circleId: string;
		userId: string;
		phone: string;
		code: string;
		cookie: string | undefined;
		now?: Date;
		requestId?: string;
	}
) {
	const now = input.now ?? new Date();
	const phone = toE164(input.phone ?? '');
	const [expText, mac] = (input.cookie ?? '').split('.');
	const exp = Number(expText);
	if (!phone || !mac || !Number.isFinite(exp) || exp < now.getTime())
		throw new AppError('VALIDATION_ERROR', 'The code has expired. Send a new code.');
	if (!/^\d{6}$/.test(input.code ?? ''))
		throw new AppError('VALIDATION_ERROR', 'Enter the 6-digit code.');
	const limit = await hit(db, `consent-otp-verify:${input.circleId}`, 5, 600, now);
	if (!limit.allowed)
		throw new AppError('USAGE_LIMIT', 'Too many attempts.', {
			safeMessage: 'Too many attempts. Please wait 10 minutes and send a new code.'
		});
	const expected = Buffer.from(otpMac({ ...input, phone }, exp), 'hex');
	const given = Buffer.from(mac, 'hex');
	if (expected.length !== given.length || !timingSafeEqual(expected, given))
		throw new AppError(
			'VALIDATION_ERROR',
			'That code did not work. Please check it and try again.'
		);
	return insertConsent(db, {
		circleId: input.circleId,
		userId: input.userId,
		subject: 'patient_self',
		method: 'patient_otp',
		requestId: input.requestId
	});
}

// --- Form actions shared by /app/onboarding and /app/consent -------------------------------

export const consentFormActions = {
	async sendPatientOtp(event: RequestEvent) {
		const db = getDb();
		const access = await requireCircleAccess(
			event,
			await currentCircleId(db, event),
			'consent.manage'
		);
		const values = await formValues(event.request);
		const started = await startPatientOtp(db, { ...access, phone: values.phone });
		event.cookies.set(CONSENT_OTP_COOKIE, started.cookie, {
			path: '/app',
			httpOnly: true,
			sameSite: 'strict',
			secure: !dev,
			maxAge: OTP_SECONDS
		});
		return { step: 'code' as const, phone: started.phone, demo: isDemoMode() };
	},

	async verifyPatientOtp(event: RequestEvent) {
		const db = getDb();
		const access = await requireCircleAccess(
			event,
			await currentCircleId(db, event),
			'consent.manage'
		);
		const values = await formValues(event.request);
		await completePatientOtp(db, {
			...access,
			phone: values.phone,
			code: values.code,
			cookie: event.cookies.get(CONSENT_OTP_COOKIE),
			requestId: event.locals.requestId
		});
		event.cookies.delete(CONSENT_OTP_COOKIE, { path: '/app' });
		return { step: 'recorded' as const };
	},

	async declareGuardian(event: RequestEvent) {
		const db = getDb();
		const access = await requireCircleAccess(
			event,
			await currentCircleId(db, event),
			'consent.manage'
		);
		const input = guardianSchema.parse(await formValues(event.request));
		await recordGuardianConsent(db, {
			...access,
			relation: input.relation,
			requestId: event.locals.requestId
		});
		return { step: 'recorded' as const };
	}
};
