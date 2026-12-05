import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careBrief, careConsent, careEmergencyCard, careShare } from '$lib/server/db/schema/care';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import { hasGrantedConsent } from '$lib/server/care/consent';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');

type Route = typeof import('../../src/routes/app/consent/+page.server');
let route: Route;
let db: Database;

async function outcome(promise: Promise<unknown>) {
	try {
		return { returned: (await promise) as { status?: number; data?: Record<string, unknown> } };
	} catch (err) {
		const { status } = err as { status?: number };
		if (status === undefined) throw err;
		return { returned: undefined, status };
	}
}

const withdraw = (user?: { id: string }) =>
	outcome(route.actions.withdraw(fakeEvent({ user, formData: {} }) as never));

/** A circle with two live shares, one already revoked, and an enabled emergency card. */
async function sharedCircle() {
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const { circle } = await createCircle(db, owner.id);
	await addMember(db, circle.id, contributor.id);
	const [brief] = await db
		.insert(careBrief)
		.values({
			circleId: circle.id,
			snapshot: await buildEmergencyBrief(db, circle.id),
			generatedBy: owner.id
		})
		.returning();
	const share = (n: number, revokedAt: Date | null = null) => ({
		circleId: circle.id,
		briefId: brief.id,
		tokenHash: `hash-${circle.id}-${n}`,
		scope: 'brief' as const,
		pinHash: 'pin-hash',
		expiresAt: new Date(Date.now() + 864e5),
		revokedAt,
		createdBy: owner.id
	});
	const earlier = new Date(Date.now() - 3600e3);
	await db.insert(careShare).values([share(1), share(2), share(3, earlier)]);
	await db.insert(careEmergencyCard).values({
		circleId: circle.id,
		tokenHash: `card-${circle.id}`,
		fields: ['name'],
		snapshot: { name: 'S. Raman (synthetic)' },
		enabled: true
	});
	return { owner, contributor, circleId: circle.id, earlier };
}

beforeAll(async () => {
	db = await createTestDb();
	route = await import('../../src/routes/app/consent/+page.server');
});

describe('consent page', () => {
	it('shows current consent and history to every member; only the owner manages', async () => {
		const { owner, contributor } = await sharedCircle();
		const asOwner = await route.load(fakeEvent({ user: { id: owner.id } }) as never);
		expect(asOwner.current).toMatchObject({ status: 'granted', method: 'guardian_declaration' });
		expect(asOwner.history).toHaveLength(1);
		expect(asOwner.canManage).toBe(true);
		const asContributor = await route.load(fakeEvent({ user: { id: contributor.id } }) as never);
		expect(asContributor.canManage).toBe(false);
		const stranger = await createUser(db);
		expect(
			(await outcome(route.load(fakeEvent({ user: { id: stranger.id } }) as never))).status
		).toBe(404);
		expect((await outcome(route.load(fakeEvent() as never))).status).toBe(401);
	});

	it('withdrawing revokes every live share and disables the emergency card', async () => {
		const { owner, circleId, earlier } = await sharedCircle();
		const result = await withdraw({ id: owner.id });
		expect(result.returned).toEqual({ step: 'withdrawn', sharesRevoked: 2 });

		const [consent] = await db.select().from(careConsent).where(eq(careConsent.circleId, circleId));
		expect(consent.status).toBe('withdrawn');
		expect(consent.withdrawnAt).toBeInstanceOf(Date);
		expect(await hasGrantedConsent(db, circleId)).toBe(false);

		const shares = await db.select().from(careShare).where(eq(careShare.circleId, circleId));
		expect(shares.every((share) => share.revokedAt !== null)).toBe(true);
		// An already revoked share keeps its original revocation time.
		expect(shares.find((share) => share.tokenHash.endsWith('-3'))!.revokedAt).toEqual(earlier);
		const [card] = await db
			.select()
			.from(careEmergencyCard)
			.where(eq(careEmergencyCard.circleId, circleId));
		expect(card.enabled).toBe(false);

		// Nothing left to withdraw; consent can then be recorded again and history keeps both.
		expect((await withdraw({ id: owner.id })).returned?.status).toBe(409);
		const regrant = await outcome(
			route.actions.declareGuardian(
				fakeEvent({
					user: { id: owner.id },
					formData: { relation: 'daughter', declaration: 'on' }
				}) as never
			)
		);
		expect(regrant.returned).toEqual({ step: 'recorded' });
		const page = await route.load(fakeEvent({ user: { id: owner.id } }) as never);
		expect(page.history.map((row) => row.status)).toEqual(['granted', 'withdrawn']);
	});

	it('withdraw is owner only: contributor 403, non-member 404, signed out 401', async () => {
		const { contributor, circleId } = await sharedCircle();
		expect((await withdraw({ id: contributor.id })).status).toBe(403);
		expect((await withdraw({ id: (await createUser(db)).id })).status).toBe(404);
		expect((await withdraw()).status).toBe(401);
		expect(await hasGrantedConsent(db, circleId)).toBe(true);
	});
});
