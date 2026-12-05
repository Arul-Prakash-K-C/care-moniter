import { beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careCircleMember } from '$lib/server/db/schema/care';
import { getActiveMembership } from '$lib/server/care/access';
import { activatePendingInvites, hashPhone } from '$lib/server/care/members';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');

type CircleRoute = typeof import('../../src/routes/app/circle/+page.server');
type OnboardingRoute = typeof import('../../src/routes/app/onboarding/+page.server');
let circleRoute: CircleRoute;
let onboarding: OnboardingRoute;
let db: Database;
let owner: Awaited<ReturnType<typeof createUser>>;
let contributor: Awaited<ReturnType<typeof createUser>>;
let circleId: string;

async function outcome(promise: Promise<unknown>) {
	try {
		return { returned: (await promise) as { status?: number; data?: Record<string, unknown> } };
	} catch (err) {
		const { status, location } = err as { status?: number; location?: string };
		if (status === undefined) throw err;
		return { returned: undefined, status, location };
	}
}

// fakeEvent's session defaults to a fresh OTP sign-in; pass stale() for one older than 10 minutes.
const stale = () => new Date(Date.now() - 11 * 60 * 1000);
const invite = (user: { id: string } | undefined, phone: string, sessionCreatedAt?: Date) =>
	outcome(
		circleRoute.actions.invite(fakeEvent({ user, sessionCreatedAt, formData: { phone } }) as never)
	);
const remove = (user: { id: string } | undefined, memberId: string, sessionCreatedAt?: Date) =>
	outcome(
		circleRoute.actions.remove(
			fakeEvent({ user, sessionCreatedAt, formData: { memberId } }) as never
		)
	);

beforeAll(async () => {
	db = await createTestDb();
	circleRoute = await import('../../src/routes/app/circle/+page.server');
	onboarding = await import('../../src/routes/app/onboarding/+page.server');
	owner = await createUser(db);
	contributor = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
	await addMember(db, circleId, contributor.id);
});

describe('invite by phone', () => {
	it('owner invites; only a keyed hash of the phone is stored; a WhatsApp link comes back', async () => {
		const result = await invite({ id: owner.id }, '98111 22233');
		expect(result.returned).toMatchObject({ invited: true });
		const link = (result.returned as unknown as { whatsApp: string }).whatsApp;
		expect(link).toMatch(/^https:\/\/wa\.me\/919811122233\?text=/);
		expect(decodeURIComponent(link)).toContain('/sign-in');
		const [row] = await db
			.select()
			.from(careCircleMember)
			.where(
				and(
					eq(careCircleMember.circleId, circleId),
					eq(careCircleMember.invitedPhoneHash, hashPhone('+919811122233'))
				)
			);
		expect(row).toMatchObject({ status: 'invited', role: 'contributor', userId: null });
		expect(row.invitedPhoneHash).not.toContain('9811122233');
	});

	it('refuses a bad number, a repeat invite and an existing member', async () => {
		expect((await invite({ id: owner.id }, '12')).returned?.status).toBe(400);
		expect((await invite({ id: owner.id }, '+919811122233')).returned?.status).toBe(409);
		expect((await invite({ id: owner.id }, contributor.phoneNumber!)).returned?.status).toBe(409);
	});

	it('needs a recent OTP sign-in: refused (nothing stored) with an old session, allowed with a fresh one', async () => {
		const phone = '+919811177788';
		const refused = await invite({ id: owner.id }, phone, stale());
		expect(refused.returned?.status).toBe(403);
		expect(refused.returned?.data).toMatchObject({ reverify: true });
		const stored = () =>
			db
				.select()
				.from(careCircleMember)
				.where(eq(careCircleMember.invitedPhoneHash, hashPhone(phone)));
		expect(await stored()).toHaveLength(0);
		expect((await invite({ id: owner.id }, phone)).returned).toMatchObject({ invited: true });
		expect(await stored()).toHaveLength(1);
	});

	it('the onboarding invite action needs a recent OTP sign-in too', async () => {
		const result = await outcome(
			onboarding.actions.invite(
				fakeEvent({
					user: { id: owner.id },
					sessionCreatedAt: stale(),
					formData: { phone: '+919811177799' }
				}) as never
			)
		);
		expect(result.returned?.data).toMatchObject({ reverify: true });
	});

	it('is owner only: contributor 403, non-member 404, signed out 401', async () => {
		// The role check comes first: a contributor gets 403, not a re-verify prompt.
		expect((await invite({ id: contributor.id }, '98111 00000', stale())).status).toBe(403);
		expect((await invite({ id: contributor.id }, '98111 00000')).status).toBe(403);
		const stranger = await createUser(db);
		expect((await invite({ id: stranger.id }, '98111 00000')).status).toBe(404);
		expect((await invite(undefined, '98111 00000')).status).toBe(401);
	});
});

describe('invite activation on first sign-in', () => {
	it('the invitee joins as a contributor when onboarding loads for their phone', async () => {
		const phone = '+919822233344';
		await invite({ id: owner.id }, phone);
		const invitee = await createUser(db, phone);
		const result = await outcome(
			onboarding.load(fakeEvent({ user: { id: invitee.id, phone } }) as never)
		);
		expect(result).toMatchObject({ status: 303, location: '/app' });
		expect(await getActiveMembership(db, invitee.id)).toEqual({ circleId, role: 'contributor' });
		// Running it again finds nothing more to activate.
		expect(await activatePendingInvites(db, invitee.id, { phone })).toEqual([]);
	});

	it('does nothing for a phone with no invite, or no phone', async () => {
		const other = await createUser(db);
		expect(await activatePendingInvites(db, other.id, { phone: other.phoneNumber })).toEqual([]);
		expect(await activatePendingInvites(db, other.id, { phone: null })).toEqual([]);
		expect(await getActiveMembership(db, other.id)).toBeNull();
	});

	it('a removed member who is invited again gets their old row back', async () => {
		const phone = '+919833344455';
		const person = await createUser(db, phone);
		const old = await addMember(db, circleId, person.id, 'contributor', 'removed');
		await invite({ id: owner.id }, phone);
		expect(await activatePendingInvites(db, person.id, { phone })).toEqual([circleId]);
		const rows = await db
			.select()
			.from(careCircleMember)
			.where(and(eq(careCircleMember.circleId, circleId), eq(careCircleMember.userId, person.id)));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ id: old.id, status: 'active' });
		const pending = await db
			.select()
			.from(careCircleMember)
			.where(eq(careCircleMember.invitedPhoneHash, hashPhone(phone)));
		expect(pending.every((row) => row.status !== 'invited')).toBe(true);
	});
});

describe('members list and removal', () => {
	it('every member sees the list with masked phones; only the owner may manage', async () => {
		const asOwner = await circleRoute.load(fakeEvent({ user: { id: owner.id } }) as never);
		expect(asOwner.canManage).toBe(true);
		const contributorRow = asOwner.members.find((m) => m.userId === contributor.id)!;
		expect(contributorRow.phoneMasked).toBe(`•••• ${contributor.phoneNumber!.slice(-4)}`);
		expect(JSON.stringify(asOwner.members)).not.toContain(contributor.phoneNumber!);
		const asContributor = await circleRoute.load(
			fakeEvent({ user: { id: contributor.id } }) as never
		);
		expect(asContributor.canManage).toBe(false);
		const stranger = await createUser(db);
		expect(
			(await outcome(circleRoute.load(fakeEvent({ user: { id: stranger.id } }) as never))).status
		).toBe(404);
		expect((await outcome(circleRoute.load(fakeEvent() as never))).status).toBe(401);
	});

	it('the owner removes a contributor, who loses access at once', async () => {
		const helper = await createUser(db);
		const member = await addMember(db, circleId, helper.id);
		expect((await remove({ id: contributor.id }, member.id)).status).toBe(403);
		expect((await remove({ id: owner.id }, member.id)).returned).toEqual({ removed: true });
		expect(await getActiveMembership(db, helper.id)).toBeNull();
	});

	it('needs a recent OTP sign-in: refused (still a member) with an old session, allowed with a fresh one', async () => {
		const helper = await createUser(db);
		const member = await addMember(db, circleId, helper.id);
		const refused = await remove({ id: owner.id }, member.id, stale());
		expect(refused.returned?.status).toBe(403);
		expect(refused.returned?.data).toMatchObject({ reverify: true });
		expect(await getActiveMembership(db, helper.id)).toEqual({ circleId, role: 'contributor' });
		expect((await remove({ id: owner.id }, member.id)).returned).toEqual({ removed: true });
		expect(await getActiveMembership(db, helper.id)).toBeNull();
	});

	it('refuses removing the owner, an unknown id and a member of another circle', async () => {
		const [ownerRow] = await db
			.select()
			.from(careCircleMember)
			.where(and(eq(careCircleMember.circleId, circleId), eq(careCircleMember.userId, owner.id)));
		expect((await remove({ id: owner.id }, ownerRow.id)).returned?.status).toBe(409);
		expect((await remove({ id: owner.id }, 'not-a-uuid')).returned?.status).toBe(404);
		const otherOwner = await createUser(db);
		const otherCircle = (await createCircle(db, otherOwner.id)).circle.id;
		const otherMember = await addMember(db, otherCircle, (await createUser(db)).id);
		expect((await remove({ id: owner.id }, otherMember.id)).returned?.status).toBe(404);
		expect(await getActiveMembership(db, otherMember.userId!)).not.toBeNull();
	});
});
