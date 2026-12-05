import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { DEMO_PHONES } from '$lib/server/auth';
import { listMemberships } from '$lib/server/care/access';
import { MAX_CIRCLES_PER_USER, createCircleWithPatient } from '$lib/server/care/circles';
import { verifyPin } from '$lib/server/care/shares';
import type { Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import { careCircle, careEmergencyCard, careShare } from '$lib/server/db/schema/care';
import { createTestDb } from '../helpers/db';
import { createCircle, createUser } from '../helpers/factories';

// The two-patient demo family (scripts/seed-demo.ts, docs/DEMO_DATA.md) against PGlite and local
// disk, as `npm run db:seed` runs it, plus the per-user circle cap.
vi.mock('$env/dynamic/private', () => ({
	env: {
		BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0123',
		BETTER_AUTH_URL: 'http://localhost:5173',
		PUBLIC_APP_URL: 'http://localhost:5173',
		DEMO_MODE: 'true',
		DOCUMENT_INTELLIGENCE_PROVIDER: 'unavailable',
		PROCESS_INLINE: 'true'
	}
}));
// The seed closes its database when it finishes; keep the shared test database open.
vi.mock('$lib/server/db/connection', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/db/connection')>()),
	closeDb: async () => {}
}));

let db: Database;
let seed: typeof import('../../scripts/seed-demo');
let bystander: { id: string };
let bystanderCircle: string;

const phoneOf = async (phone: string) =>
	(await db.select().from(user).where(eq(user.phoneNumber, phone)))[0];

beforeAll(async () => {
	db = await createTestDb();
	seed = await import('../../scripts/seed-demo');
	bystander = await createUser(db, '+919811100099');
	bystanderCircle = (await createCircle(db, bystander.id, { patientName: 'Not demo' })).circle.id;
}, 120_000);

describe('the demo seed', () => {
	it('creates two patients with the documented roles, shares and cards', async () => {
		const summary = await seed.seedDemoCircle();
		expect(summary).toContain('246810');
		expect(summary).toContain(`PIN ${seed.DEMO_SHARE_PINS.raman}`);

		const priya = await phoneOf(DEMO_PHONES[0]);
		const roles = (await listMemberships(db, priya.id)).map((row) => row.role);
		expect(roles).toEqual(['owner', 'owner']);
		const karthik = await phoneOf(DEMO_PHONES[1]);
		expect((await listMemberships(db, karthik.id)).map((row) => row.role)).toEqual([
			'contributor',
			'contributor'
		]);

		const circles = (await listMemberships(db, priya.id)).map((row) => row.circleId);
		const shares = await db.select().from(careShare).where(inArray(careShare.circleId, circles));
		const active = shares.filter((share) => !share.revokedAt);
		expect(active).toHaveLength(2);
		expect(shares.filter((share) => share.revokedAt)).toHaveLength(2);
		const pins = Object.values(seed.DEMO_SHARE_PINS);
		for (const share of active)
			expect(
				(await Promise.all(pins.map((pin) => verifyPin(pin, share.pinHash)))).some(Boolean)
			).toBe(true);
		const cards = await db
			.select()
			.from(careEmergencyCard)
			.where(inArray(careEmergencyCard.circleId, circles));
		expect(cards).toHaveLength(2);
	}, 300_000);

	it('leaves an existing family alone without --reset-demo', async () => {
		expect(await seed.seedDemoCircle()).toContain('nothing changed');
	}, 60_000);

	it('--reset-demo recreates the family and never touches other users', async () => {
		const before = await db.select({ id: careCircle.id }).from(careCircle);
		await seed.seedDemoCircle({ resetDemo: true });
		const priya = await phoneOf(DEMO_PHONES[0]);
		expect(await listMemberships(db, priya.id)).toHaveLength(2);
		const after = await db.select({ id: careCircle.id }).from(careCircle);
		expect(after).toHaveLength(before.length);
		expect(after.some((row) => row.id === bystanderCircle)).toBe(true);
		expect((await listMemberships(db, bystander.id)).map((row) => row.circleId)).toEqual([
			bystanderCircle
		]);
	}, 300_000);
});

describe('circles per user', () => {
	it(`refuses circle number ${MAX_CIRCLES_PER_USER + 1}`, async () => {
		const owner = await createUser(db);
		const input = { circleName: 'Care', displayName: 'Synthetic patient' } as never;
		for (let i = 0; i < MAX_CIRCLES_PER_USER; i += 1)
			await createCircleWithPatient(db, owner.id, input, undefined, { another: true });
		await expect(
			createCircleWithPatient(db, owner.id, input, undefined, { another: true })
		).rejects.toMatchObject({ code: 'CONFLICT' });
	});
});
