import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { listMemberships } from '$lib/server/care/access';
import { inviteMember } from '$lib/server/care/members';
import type { Database } from '$lib/server/db';
import { careCircleMember, careConsent, carePatient } from '$lib/server/db/schema/care';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

// Several patients per person: the `circle` cookie selects the circle, the app shell lists them,
// the switch endpoint checks membership, "Add another patient" creates a second circle, and an
// invite into a second circle adds a membership.
vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');
vi.stubEnv('DEMO_MODE', 'true');

let db: Database;
let layout: typeof import('../../src/routes/app/+layout.server');
let onboarding: typeof import('../../src/routes/app/onboarding/+page.server');
let switchRoute: typeof import('../../src/routes/app/switch/+server');
let home: typeof import('$lib/server/care/home');

/** Status of a thrown SvelteKit error/redirect, or the value returned. */
async function outcome(promise: unknown) {
	try {
		return { returned: await promise } as { returned: unknown; status?: number; location?: string };
	} catch (err) {
		const { status, location } = err as { status?: number; location?: string };
		if (status === undefined) throw err;
		return { returned: undefined, status, location };
	}
}

let priya: { id: string; phoneNumber: string | null };
let raman: string;
let lakshmi: string;
let stranger: string;

beforeAll(async () => {
	db = await createTestDb();
	layout = await import('../../src/routes/app/+layout.server');
	onboarding = await import('../../src/routes/app/onboarding/+page.server');
	switchRoute = await import('../../src/routes/app/switch/+server');
	home = await import('$lib/server/care/home');
	priya = await createUser(db);
	raman = (await createCircle(db, priya.id, { patientName: 'S. Raman' })).circle.id;
	// A second circle where Priya is a contributor, created later (so Raman's is the oldest).
	const other = await createUser(db);
	lakshmi = (await createCircle(db, other.id, { patientName: 'R. Lakshmi' })).circle.id;
	await addMember(db, lakshmi, priya.id);
	stranger = (await createCircle(db, (await createUser(db)).id, { patientName: 'Someone else' }))
		.circle.id;
});

const shell = (cookies?: Record<string, string>) =>
	layout.load(
		fakeEvent({ user: { id: priya.id }, url: 'http://localhost/app', cookies }) as never
	) as Promise<{ circleId: string; role: string; circles: { id: string; patientName: string }[] }>;

describe('the current circle', () => {
	it('defaults to the oldest membership and lists every circle by patient name', async () => {
		const data = await shell();
		expect(data.circleId).toBe(raman);
		expect(data.role).toBe('owner');
		expect(data.circles.map((row) => row.patientName)).toEqual(['S. Raman', 'R. Lakshmi']);
	});

	it('follows the circle cookie when the user is a member', async () => {
		const data = await shell({ circle: lakshmi });
		expect(data).toMatchObject({ circleId: lakshmi, role: 'contributor' });
		const access = await home.requireOwnCircle(
			db,
			fakeEvent({ user: { id: priya.id }, cookies: { circle: lakshmi } }),
			'record.view'
		);
		expect(access).toMatchObject({ circleId: lakshmi, role: 'contributor' });
	});

	it('falls back safely when the cookie names a circle the user is not in', async () => {
		for (const forged of [stranger, 'not-a-uuid', '00000000-0000-0000-0000-000000000000']) {
			expect((await shell({ circle: forged })).circleId).toBe(raman);
			const access = await home.requireOwnCircle(
				db,
				fakeEvent({ user: { id: priya.id }, cookies: { circle: forged } }),
				'record.view'
			);
			expect(access.circleId).toBe(raman);
		}
	});
});

describe('POST /app/switch', () => {
	const post = (circleId: string, user: { id: string } | null = { id: priya.id }) => {
		const event = fakeEvent({ user: user ?? undefined, method: 'POST', formData: { circleId } });
		return { event, result: outcome(switchRoute.POST(event as never)) };
	};

	it('switches to a circle the user belongs to and reloads /app', async () => {
		const { event, result } = post(lakshmi);
		expect(await result).toMatchObject({ status: 303, location: '/app' });
		expect(event.cookieJar.get('circle')).toBe(lakshmi);
	});

	it('refuses a circle the user does not belong to (404, no cookie)', async () => {
		for (const circleId of [stranger, 'junk', '']) {
			const { event, result } = post(circleId);
			expect((await result).status).toBe(404);
			expect(event.cookieJar.has('circle')).toBe(false);
		}
	});

	it('refuses a removed member and signed-out requests', async () => {
		const removed = await createUser(db);
		await addMember(db, lakshmi, removed.id, 'contributor', 'removed');
		expect((await post(lakshmi, { id: removed.id }).result).status).toBe(404);
		expect((await post(lakshmi, null).result).status).toBe(401);
	});
});

describe('Add another patient', () => {
	const form = {
		circleName: "Amma's care",
		displayName: 'R. Lakshmi (synthetic)',
		dateOfBirth: '1968-02-18',
		sex: 'female',
		preferredLanguage: 'ta',
		bloodGroup: 'O+',
		contactName: 'Karthik',
		contactRelation: 'son',
		contactPhone: '9000000002'
	};

	it('opens step 1 for an existing owner only with ?new=1', async () => {
		const plain = fakeEvent({ user: { id: priya.id }, url: 'http://localhost/app/onboarding' });
		expect(await onboarding.load(plain as never)).toEqual({ step: 'invite', another: false });
		const add = fakeEvent({
			user: { id: priya.id },
			url: 'http://localhost/app/onboarding?new=1'
		});
		expect(await onboarding.load(add as never)).toEqual({ step: 'circle', another: true });
	});

	it('creates a second circle, switches to it and continues with consent', async () => {
		const owner = await createUser(db);
		const first = (await createCircle(db, owner.id)).circle.id;
		const create = fakeEvent({ user: { id: owner.id }, formData: { ...form, another: '1' } });
		expect(await outcome(onboarding.actions.create(create as never))).toMatchObject({
			status: 303,
			location: '/app/onboarding'
		});
		const second = create.cookieJar.get('circle')!;
		expect(second).toBeTruthy();
		expect(second).not.toBe(first);
		expect((await listMemberships(db, owner.id)).map((row) => row.role)).toEqual([
			'owner',
			'owner'
		]);
		const [patient] = await db.select().from(carePatient).where(eq(carePatient.circleId, second));
		expect(patient.displayName).toBe('R. Lakshmi (synthetic)');

		// The next request carries the cookie: consent is asked for the new circle.
		const cookies = { circle: second };
		const next = fakeEvent({ user: { id: owner.id }, cookies });
		expect(await onboarding.load(next as never)).toEqual({ step: 'consent', another: false });
		const declare = fakeEvent({
			user: { id: owner.id },
			cookies,
			formData: { relation: 'son', declaration: 'on' }
		});
		expect(await outcome(onboarding.actions.declareGuardian(declare as never))).toMatchObject({
			status: 303
		});
		const consents = await db.select().from(careConsent).where(eq(careConsent.circleId, second));
		expect(consents).toHaveLength(1);
		expect(consents[0]).toMatchObject({ status: 'granted', subject: 'lawful_guardian' });
	});

	it('still refuses a second circle without the explicit path (409)', async () => {
		const owner = await createUser(db);
		await createCircle(db, owner.id);
		const create = fakeEvent({ user: { id: owner.id }, formData: form });
		const failure = (await outcome(onboarding.actions.create(create as never))).returned as {
			status: number;
		};
		expect(failure.status).toBe(409);
		expect(create.cookieJar.has('circle')).toBe(false);
	});
});

describe('an invite into a second circle', () => {
	it('adds a second membership on the next app load', async () => {
		const helperPhone = '+919811100022';
		const helper = await createUser(db, helperPhone);
		const own = (await createCircle(db, helper.id)).circle.id;
		await inviteMember(db, { circleId: raman, invitedBy: priya.id, phone: helperPhone });
		const data = (await layout.load(
			fakeEvent({
				user: { id: helper.id, phone: helperPhone },
				url: 'http://localhost/app'
			}) as never
		)) as { circleId: string; circles: { id: string }[] };
		expect(data.circleId).toBe(own);
		expect(data.circles.map((row) => row.id)).toEqual([own, raman]);
		const [member] = await db
			.select()
			.from(careCircleMember)
			.where(eq(careCircleMember.userId, helper.id))
			.orderBy(careCircleMember.createdAt)
			.offset(1);
		expect(member).toMatchObject({ circleId: raman, role: 'contributor', status: 'active' });
	});
});
