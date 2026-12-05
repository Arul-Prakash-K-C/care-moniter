import { beforeAll, describe, expect, it } from 'vitest';
import { getActiveMembership, requireCircleAccess } from '$lib/server/care/access';
import { capabilities, type Capability } from '$lib/server/care/capabilities';
import type { Database } from '$lib/server/db';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

const contributorAllowed = new Set<Capability>([
	'document.upload',
	'record.view',
	'brief.create',
	'note.add'
]);

async function statusOf(promise: Promise<unknown>) {
	try {
		await promise;
		return 200;
	} catch (err) {
		return (err as { status?: number }).status ?? 500;
	}
}

let db: Database;
let circleId: string;
let otherCircleId: string;
const ids = { owner: '', contributor: '', removed: '', outsider: '' };

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const removed = await createUser(db);
	const outsider = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
	otherCircleId = (await createCircle(db, outsider.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor', 'active');
	await addMember(db, circleId, removed.id, 'contributor', 'removed');
	Object.assign(ids, {
		owner: owner.id,
		contributor: contributor.id,
		removed: removed.id,
		outsider: outsider.id
	});
});

describe('requireCircleAccess', () => {
	for (const capability of capabilities) {
		describe(capability, () => {
			it('owner is allowed', async () => {
				const access = await requireCircleAccess(
					fakeEvent({ user: { id: ids.owner } }),
					circleId,
					capability
				);
				expect(access).toEqual({ userId: ids.owner, circleId, role: 'owner' });
			});

			it(`contributor is ${contributorAllowed.has(capability) ? 'allowed' : 'refused (403)'}`, async () => {
				const status = await statusOf(
					requireCircleAccess(fakeEvent({ user: { id: ids.contributor } }), circleId, capability)
				);
				expect(status).toBe(contributorAllowed.has(capability) ? 200 : 403);
			});

			it('removed member gets 404', async () => {
				expect(
					await statusOf(
						requireCircleAccess(fakeEvent({ user: { id: ids.removed } }), circleId, capability)
					)
				).toBe(404);
			});

			it('member of another circle gets 404', async () => {
				expect(
					await statusOf(
						requireCircleAccess(fakeEvent({ user: { id: ids.outsider } }), circleId, capability)
					)
				).toBe(404);
			});

			it('signed out gets 401', async () => {
				expect(await statusOf(requireCircleAccess(fakeEvent(), circleId, capability))).toBe(401);
			});
		});
	}

	it('contributor may create an emergency (brief-only) share but not one with documents', async () => {
		const event = fakeEvent({ user: { id: ids.contributor } });
		expect(
			await statusOf(requireCircleAccess(event, circleId, 'share.create', { shareScope: 'brief' }))
		).toBe(200);
		expect(
			await statusOf(
				requireCircleAccess(event, circleId, 'share.create', { shareScope: 'brief_and_documents' })
			)
		).toBe(403);
	});

	it('treats a malformed or unknown circle id as not found', async () => {
		const event = fakeEvent({ user: { id: ids.owner } });
		expect(await statusOf(requireCircleAccess(event, 'not-a-uuid', 'record.view'))).toBe(404);
		expect(
			await statusOf(
				requireCircleAccess(event, '00000000-0000-4000-8000-000000000000', 'record.view')
			)
		).toBe(404);
	});

	it('re-reads membership on every call (removal takes effect at once)', async () => {
		const later = await createUser(db);
		const member = await addMember(db, circleId, later.id, 'contributor', 'active');
		const event = fakeEvent({ user: { id: later.id } });
		expect(await statusOf(requireCircleAccess(event, circleId, 'record.view'))).toBe(200);
		const { careCircleMember } = await import('$lib/server/db/schema/care');
		const { eq } = await import('drizzle-orm');
		await db
			.update(careCircleMember)
			.set({ status: 'removed' })
			.where(eq(careCircleMember.id, member.id));
		expect(await statusOf(requireCircleAccess(event, circleId, 'record.view'))).toBe(404);
	});
});

describe('getActiveMembership', () => {
	it('returns the active circle, or null for removed and unknown users', async () => {
		expect(await getActiveMembership(db, ids.owner)).toEqual({ circleId, role: 'owner' });
		expect(await getActiveMembership(db, ids.outsider)).toEqual({
			circleId: otherCircleId,
			role: 'owner'
		});
		expect(await getActiveMembership(db, ids.removed)).toBeNull();
		expect(await getActiveMembership(db, 'nobody')).toBeNull();
	});
});
