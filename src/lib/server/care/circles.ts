import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { z, ZodError } from 'zod';
import { recordAuditEvent } from '$lib/server/audit';
import { getActiveMembership, listMemberships } from '$lib/server/care/access';
import type { Database } from '$lib/server/db';
import { careCircle, careCircleMember, carePatient } from '$lib/server/db/schema/care';
import { AppError, isAppError } from '$lib/server/errors';
import { PHONE_ERROR, toE164 } from '$lib/safe-next';

const optionalText = (max: number) =>
	z.preprocess(
		(value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
		z.string().trim().max(max).optional()
	);

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** Onboarding steps 1 and 2: the circle and the patient profile. */
export const onboardingSchema = z
	.object({
		circleName: z
			.string({ error: 'Name your care circle.' })
			.trim()
			.min(1, 'Name your care circle.')
			.max(80, 'Use 80 characters or fewer.'),
		displayName: z
			.string({ error: "Enter the patient's name." })
			.trim()
			.min(1, "Enter the patient's name.")
			.max(100, 'Use 100 characters or fewer.'),
		dateOfBirth: optionalText(10).refine(
			(value) =>
				value === undefined ||
				(isoDate.test(value) &&
					!Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
					new Date(`${value}T00:00:00Z`) <= new Date() &&
					value >= '1900-01-01'),
			'Enter a real date of birth, not in the future.'
		),
		sex: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.enum(['male', 'female', 'other']).optional()
		),
		preferredLanguage: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.enum(['ta', 'en', 'other']).optional()
		),
		bloodGroup: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional()
		),
		contactName: optionalText(100),
		contactRelation: optionalText(60),
		contactPhone: optionalText(20)
	})
	.superRefine((value, ctx) => {
		if (!value.contactName && !value.contactPhone) return;
		if (!value.contactName)
			ctx.addIssue({ code: 'custom', path: ['contactName'], message: 'Enter the contact name.' });
		if (!value.contactPhone || !toE164(value.contactPhone))
			ctx.addIssue({
				code: 'custom',
				path: ['contactPhone'],
				message: PHONE_ERROR
			});
	});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

// shortcut: a flat cap of 5 circles (patients) per user keeps the switcher short and limits abuse; make it a plan setting if families need more.
export const MAX_CIRCLES_PER_USER = 5;

/**
 * Creates the circle, the owner membership and the patient profile in one transaction.
 * The caller must be signed in. A user who already belongs to a circle creates another only
 * through the explicit "Add another patient" path (`another: true`), so a double-submitted first
 * onboarding cannot create two circles.
 */
export async function createCircleWithPatient(
	db: Database,
	userId: string,
	input: OnboardingInput,
	requestId?: string,
	options: { another?: boolean } = {}
) {
	if (!options.another && (await getActiveMembership(db, userId)))
		throw new AppError('CONFLICT', 'You already belong to a care circle.');
	if ((await listMemberships(db, userId)).length >= MAX_CIRCLES_PER_USER)
		throw new AppError('CONFLICT', `You can be in at most ${MAX_CIRCLES_PER_USER} care circles.`);
	const circle = await db.transaction(async (tx) => {
		const [created] = await tx
			.insert(careCircle)
			.values({ name: input.circleName, ownerUserId: userId })
			.returning();
		await tx
			.insert(careCircleMember)
			.values({ circleId: created.id, userId, role: 'owner', status: 'active' });
		await tx.insert(carePatient).values({
			circleId: created.id,
			displayName: input.displayName,
			dateOfBirth: input.dateOfBirth ?? null,
			sex: input.sex ?? null,
			preferredLanguage: input.preferredLanguage ?? null,
			bloodGroup: input.bloodGroup ?? null,
			emergencyContacts:
				input.contactName && input.contactPhone
					? [
							{
								name: input.contactName,
								relation: input.contactRelation ?? '',
								phone: toE164(input.contactPhone) ?? input.contactPhone
							}
						]
					: []
		});
		return created;
	});
	await recordAuditEvent(db, {
		action: 'circle.created',
		actorId: userId,
		circleId: circle.id,
		resourceType: 'care_circle',
		resourceId: circle.id,
		requestId
	});
	return circle;
}

/** The signed-in user's circle id (a selector only: callers still call requireCircleAccess). */
export async function currentCircleId(db: Database, event: Pick<RequestEvent, 'locals'>) {
	const userId = event.locals.user?.id;
	if (!userId) throw error(401, 'Please sign in to continue.');
	const membership = await getActiveMembership(db, userId, event.locals.selectedCircle);
	if (!membership) throw error(404, 'Not found');
	return membership.circleId;
}

/** Form data as a plain object of strings (files are ignored). */
export async function formValues(request: Request) {
	const form = await request.formData();
	const values: Record<string, string> = {};
	for (const [key, value] of form) if (typeof value === 'string') values[key] = value;
	return values;
}

/**
 * Turns expected errors in a form action into `fail()` with a safe message: validation (400,
 * with the field), AppError (its status and safe message; `reverify` when a fresh OTP is
 * needed). HTTP errors from access checks (401/403/404) and redirects pass through.
 */
export async function runFormAction<T>(work: () => Promise<T>) {
	try {
		return await work();
	} catch (err) {
		if (err instanceof ZodError) {
			const issue = err.issues[0];
			return fail(400, {
				message: issue?.message ?? 'Please check the form.',
				field: issue?.path.join('.') ?? null,
				reverify: false
			});
		}
		if (isAppError(err))
			return fail(err.status, {
				message: err.safeMessage,
				field: null,
				reverify: err.details?.reason === 'reverify'
			});
		throw err;
	}
}
