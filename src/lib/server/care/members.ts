import { createHmac } from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { recordAuditEvent } from '$lib/server/audit';
import { realEmail, requireRecentVerification } from '$lib/server/auth';
import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId, formValues } from '$lib/server/care/circles';
import { getServerEnv } from '$lib/server/config/env';
import { getDb, type Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import { careCircleMember } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { toE164 } from '$lib/safe-next';

/** The app secret used to key phone hashes and consent OTP MACs. */
export function appSecret() {
	const secret = getServerEnv().BETTER_AUTH_SECRET;
	if (!secret) throw new AppError('INTERNAL_ERROR', 'BETTER_AUTH_SECRET is not configured.');
	return secret;
}

/**
 * Keyed hash of an E.164 phone. Phone numbers are a small space, so a plain SHA-256 could be
 * reversed by brute force; HMAC with the app secret cannot without the secret.
 */
// shortcut: rotating BETTER_AUTH_SECRET orphans pending invites, add a key id column when secrets rotate.
export function hashPhone(phone: string) {
	return createHmac('sha256', appSecret()).update(`phone:${phone}`).digest('hex');
}

/** Keyed hash of a lowercased email, for the same reason as hashPhone. */
export function hashEmail(email: string) {
	return createHmac('sha256', appSecret())
		.update(`email:${email.trim().toLowerCase()}`)
		.digest('hex');
}

const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** "•••• 3210": enough for the owner to recognise a member, never the full number. */
export function maskPhone(phone: string | null) {
	return phone ? `•••• ${phone.slice(-4)}` : null;
}

/** "p•••@example.com" for an email account. */
export function maskEmail(email: string | null) {
	return email ? `${email.slice(0, 1)}•••@${email.split('@')[1] ?? ''}` : null;
}

export async function listMembers(db: Database, circleId: string) {
	const rows = await db
		.select({
			id: careCircleMember.id,
			userId: careCircleMember.userId,
			role: careCircleMember.role,
			status: careCircleMember.status,
			createdAt: careCircleMember.createdAt,
			phone: user.phoneNumber,
			email: user.email
		})
		.from(careCircleMember)
		.leftJoin(user, eq(user.id, careCircleMember.userId))
		.where(
			and(
				eq(careCircleMember.circleId, circleId),
				inArray(careCircleMember.status, ['active', 'invited'])
			)
		)
		.orderBy(asc(careCircleMember.createdAt));
	return rows.map(({ phone, email, ...row }) => ({
		...row,
		phoneMasked: maskPhone(phone),
		emailMasked: maskEmail(realEmail(email))
	}));
}

/**
 * Invites a contributor by phone or, when `email` is given, by email. Only a keyed hash of the
 * phone or email is stored; the invite becomes an active membership when that person signs in
 * with it (activatePendingInvites).
 */
export async function inviteMember(
	db: Database,
	input: { circleId: string; invitedBy: string; phone?: string; email?: string; requestId?: string }
) {
	const byEmail = Boolean(input.email?.trim());
	const email = byEmail ? input.email!.trim().toLowerCase() : null;
	const phone = byEmail ? null : toE164(input.phone ?? '');
	if (byEmail && (!email || !emailPattern.test(email) || !realEmail(email)))
		throw new AppError('VALIDATION_ERROR', 'Enter an email address, for example name@example.com.');
	if (!byEmail && !phone)
		throw new AppError('VALIDATION_ERROR', 'Enter a mobile number, for example 98765 43210.');
	const phoneHash = phone ? hashPhone(phone) : null;
	const emailHash = email ? hashEmail(email) : null;

	const [existingUser] = await db
		.select({ id: user.id })
		.from(user)
		.where(email ? eq(user.email, email) : eq(user.phoneNumber, phone!))
		.limit(1);
	if (existingUser) {
		const [member] = await db
			.select({ id: careCircleMember.id })
			.from(careCircleMember)
			.where(
				and(
					eq(careCircleMember.circleId, input.circleId),
					eq(careCircleMember.userId, existingUser.id),
					eq(careCircleMember.status, 'active')
				)
			)
			.limit(1);
		if (member) throw new AppError('CONFLICT', 'This person is already in your circle.');
	}
	const [pending] = await db
		.select({ id: careCircleMember.id })
		.from(careCircleMember)
		.where(
			and(
				eq(careCircleMember.circleId, input.circleId),
				eq(careCircleMember.status, 'invited'),
				emailHash
					? eq(careCircleMember.invitedEmailHash, emailHash)
					: eq(careCircleMember.invitedPhoneHash, phoneHash!)
			)
		)
		.limit(1);
	if (pending)
		throw new AppError(
			'CONFLICT',
			email ? 'This email has already been invited.' : 'This number has already been invited.'
		);

	const [invite] = await db
		.insert(careCircleMember)
		.values({
			circleId: input.circleId,
			userId: null,
			role: 'contributor',
			status: 'invited',
			invitedPhoneHash: phoneHash,
			invitedEmailHash: emailHash,
			invitedBy: input.invitedBy
		})
		.returning({ id: careCircleMember.id });
	await recordAuditEvent(db, {
		action: 'member.invited',
		actorId: input.invitedBy,
		circleId: input.circleId,
		resourceType: 'care_circle_member',
		resourceId: invite.id,
		requestId: input.requestId
	});
	return { id: invite.id, phone, email };
}

/** A WhatsApp "click to chat" link the owner sends themselves. No health content, no token. */
export function whatsAppInviteLink(phone: string, appUrl: string) {
	const text = `You have been added to a CareThread family circle. Sign in with this phone number to join: ${appUrl.replace(/\/$/, '')}/sign-in`;
	return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** The email twin of whatsAppInviteLink: a mailto: link the owner sends from their own mail app. */
export function emailInviteLink(email: string, appUrl: string) {
	const body = `You have been added to a CareThread family circle. Sign in with this email address to join: ${appUrl.replace(/\/$/, '')}/sign-in`;
	return `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent('CareThread invite')}&body=${encodeURIComponent(body)}`;
}

/**
 * Turns every pending invite for this phone or email into an active contributor membership for
 * `userId`. Called on the invitee's first visit after sign-in (the app layout sends users
 * without a circle to onboarding, whose load calls this). Returns the circles joined.
 */
export async function activatePendingInvites(
	db: Database,
	userId: string,
	contact: { phone?: string | null; email?: string | null },
	requestId?: string
) {
	const matches = [
		...(contact.phone ? [eq(careCircleMember.invitedPhoneHash, hashPhone(contact.phone))] : []),
		...(contact.email ? [eq(careCircleMember.invitedEmailHash, hashEmail(contact.email))] : [])
	];
	if (!matches.length) return [];
	const invites = await db
		.select({ id: careCircleMember.id, circleId: careCircleMember.circleId })
		.from(careCircleMember)
		.where(
			and(eq(careCircleMember.status, 'invited'), isNull(careCircleMember.userId), or(...matches))
		);
	const joined: string[] = [];
	for (const invite of invites) {
		const memberId = await db.transaction(async (tx) => {
			// A person removed earlier keeps their old row (unique per circle and user): reuse it.
			const [previous] = await tx
				.select({ id: careCircleMember.id, status: careCircleMember.status })
				.from(careCircleMember)
				.where(
					and(eq(careCircleMember.circleId, invite.circleId), eq(careCircleMember.userId, userId))
				)
				.limit(1);
			if (previous) {
				await tx.delete(careCircleMember).where(eq(careCircleMember.id, invite.id));
				if (previous.status !== 'active')
					await tx
						.update(careCircleMember)
						.set({ status: 'active', role: 'contributor' })
						.where(eq(careCircleMember.id, previous.id));
				return previous.id;
			}
			await tx
				.update(careCircleMember)
				.set({ userId, status: 'active' })
				.where(eq(careCircleMember.id, invite.id));
			return invite.id;
		});
		await recordAuditEvent(db, {
			action: 'member.joined',
			actorId: userId,
			circleId: invite.circleId,
			resourceType: 'care_circle_member',
			resourceId: memberId,
			requestId
		});
		joined.push(invite.circleId);
	}
	return joined;
}

/** Removes a contributor or cancels a pending invite. The owner cannot be removed. */
export async function removeMember(
	db: Database,
	input: { circleId: string; memberId: string; actorId: string; requestId?: string }
) {
	const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	if (!uuid.test(input.memberId ?? '')) throw new AppError('NOT_FOUND', 'Member not found.');
	const [member] = await db
		.select({ id: careCircleMember.id, role: careCircleMember.role })
		.from(careCircleMember)
		.where(
			and(
				eq(careCircleMember.id, input.memberId),
				eq(careCircleMember.circleId, input.circleId),
				inArray(careCircleMember.status, ['active', 'invited'])
			)
		)
		.limit(1);
	if (!member) throw new AppError('NOT_FOUND', 'Member not found.');
	if (member.role === 'owner') throw new AppError('CONFLICT', 'The owner cannot be removed.');
	await db
		.update(careCircleMember)
		.set({ status: 'removed' })
		.where(eq(careCircleMember.id, member.id));
	await recordAuditEvent(db, {
		action: 'member.removed',
		actorId: input.actorId,
		circleId: input.circleId,
		resourceType: 'care_circle_member',
		resourceId: member.id,
		requestId: input.requestId
	});
}

// --- Form actions shared by /app/onboarding and /app/circle --------------------------------

export const memberFormActions = {
	async invite(event: RequestEvent) {
		const db = getDb();
		const access = await requireCircleAccess(
			event,
			await currentCircleId(db, event),
			'member.manage'
		);
		// A stolen or leftover owner session must not add or remove people.
		requireRecentVerification(event);
		const values = await formValues(event.request);
		const invite = await inviteMember(db, {
			circleId: access.circleId,
			invitedBy: access.userId,
			phone: values.phone,
			email: values.email,
			requestId: event.locals.requestId
		});
		const appUrl = getServerEnv().PUBLIC_APP_URL;
		return invite.email
			? { invited: true as const, mail: emailInviteLink(invite.email, appUrl) }
			: { invited: true as const, whatsApp: whatsAppInviteLink(invite.phone!, appUrl) };
	},

	async remove(event: RequestEvent) {
		const db = getDb();
		const access = await requireCircleAccess(
			event,
			await currentCircleId(db, event),
			'member.manage'
		);
		// A stolen or leftover owner session must not add or remove people.
		requireRecentVerification(event);
		const values = await formValues(event.request);
		await removeMember(db, {
			circleId: access.circleId,
			memberId: values.memberId,
			actorId: access.userId,
			requestId: event.locals.requestId
		});
		return { removed: true as const };
	}
};
