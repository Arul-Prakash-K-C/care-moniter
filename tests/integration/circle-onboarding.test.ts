import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAuditEvent,
	careCircle,
	careCircleMember,
	careConsent,
	carePatient
} from '$lib/server/db/schema/care';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-0123');
vi.stubEnv('DEMO_MODE', 'true');

type Route = typeof import('../../src/routes/app/onboarding/+page.server');
let route: Route;
let db: Database;

/** Status of a thrown SvelteKit error/redirect, or the value returned. */
async function outcome(promise: Promise<unknown>) {
	try {
		return { returned: await promise } as { returned: unknown; status?: number; location?: string };
	} catch (err) {
		const { status, location } = err as { status?: number; location?: string };
		if (status === undefined) throw err;
		return { returned: undefined, status, location };
	}
}

const validForm = {
	circleName: "Appa's care",
	displayName: 'S. Raman (synthetic)',
	dateOfBirth: '1962-04-10',
	sex: 'male',
	preferredLanguage: 'ta',
	bloodGroup: 'B+',
	contactName: 'Priya',
	contactRelation: 'daughter',
	contactPhone: '98765 43210'
};

const call = (
	action: keyof Route['actions'],
	user: { id: string; phone?: string } | undefined,
	formData: Record<string, string>,
	cookies?: Record<string, string>
) => {
	const event = fakeEvent({ user, formData, cookies });
	return { event, result: outcome(route.actions[action](event as never)) };
};

beforeAll(async () => {
	db = await createTestDb();
	route = await import('../../src/routes/app/onboarding/+page.server');
});

describe('onboarding: create the circle and patient', () => {
	it('creates circle, owner membership and patient, then moves to consent', async () => {
		const me = await createUser(db);
		const { result } = call('create', { id: me.id }, validForm);
		expect(await result).toMatchObject({ status: 303, location: '/app/onboarding' });

		const [member] = await db
			.select()
			.from(careCircleMember)
			.where(eq(careCircleMember.userId, me.id));
		expect(member).toMatchObject({ role: 'owner', status: 'active' });
		const [patient] = await db
			.select()
			.from(carePatient)
			.where(eq(carePatient.circleId, member.circleId));
		expect(patient).toMatchObject({
			displayName: 'S. Raman (synthetic)',
			dateOfBirth: '1962-04-10',
			bloodGroup: 'B+',
			emergencyContacts: [{ name: 'Priya', relation: 'daughter', phone: '+919876543210' }]
		});
		const audit = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.circleId, member.circleId));
		expect(audit.map((row) => row.eventType)).toContain('circle.created');

		const data = await route.load(fakeEvent({ user: { id: me.id } }) as never);
		expect(data).toEqual({ step: 'consent', another: false });
	});

	it('refuses missing and invalid fields with the field name', async () => {
		const me = await createUser(db);
		for (const [field, value] of [
			['circleName', ''],
			['displayName', '   '],
			['dateOfBirth', '2999-01-01'],
			['bloodGroup', 'Z+'],
			['contactPhone', '12']
		] as const) {
			const { result } = call('create', { id: me.id }, { ...validForm, [field]: value });
			const failure = (await result).returned as { status: number; data: { field: string } };
			expect(failure.status).toBe(400);
			expect(failure.data.field).toBe(field);
		}
		expect(await db.select().from(careCircle).where(eq(careCircle.ownerUserId, me.id))).toEqual([]);
	});

	it('refuses a second circle for someone who already has one (409)', async () => {
		const me = await createUser(db);
		await createCircle(db, me.id);
		const { result } = call('create', { id: me.id }, validForm);
		expect(((await result).returned as { status: number }).status).toBe(409);
	});

	it('refuses signed-out requests (401)', async () => {
		expect((await call('create', undefined, validForm).result).status).toBe(401);
		expect((await outcome(route.load(fakeEvent() as never))).status).toBe(401);
	});

	it('sends contributors and finished owners on to the right step', async () => {
		const owner = await createUser(db);
		const contributor = await createUser(db);
		const { circle } = await createCircle(db, owner.id);
		await addMember(db, circle.id, contributor.id);
		expect(await route.load(fakeEvent({ user: { id: owner.id } }) as never)).toEqual({
			step: 'invite',
			another: false
		});
		expect(
			await outcome(route.load(fakeEvent({ user: { id: contributor.id } }) as never))
		).toMatchObject({ status: 303, location: '/app' });
		const fresh = await createUser(db);
		expect(await route.load(fakeEvent({ user: { id: fresh.id } }) as never)).toEqual({
			step: 'circle',
			another: false
		});
	});
});

describe('onboarding: consent', () => {
	async function circleWithoutConsent() {
		const owner = await createUser(db);
		const { result } = call('create', { id: owner.id }, validForm);
		await result;
		const [member] = await db
			.select()
			.from(careCircleMember)
			.where(eq(careCircleMember.userId, owner.id));
		return { owner, circleId: member.circleId };
	}

	it('records a guardian declaration and moves to the invite step', async () => {
		const { owner, circleId } = await circleWithoutConsent();
		const { result } = call(
			'declareGuardian',
			{ id: owner.id },
			{ relation: 'daughter', declaration: 'on' }
		);
		expect(await result).toMatchObject({ status: 303, location: '/app/onboarding' });
		const [consent] = await db.select().from(careConsent).where(eq(careConsent.circleId, circleId));
		expect(consent).toMatchObject({
			subject: 'lawful_guardian',
			method: 'guardian_declaration',
			guardianRelation: 'daughter',
			status: 'granted',
			policyVersion: 'v1',
			grantedByUserId: owner.id
		});
		expect(await route.load(fakeEvent({ user: { id: owner.id } }) as never)).toEqual({
			step: 'invite',
			another: false
		});
	});

	it('refuses a declaration without the tick or relation', async () => {
		const { owner } = await circleWithoutConsent();
		const forms: Record<string, string>[] = [
			{ relation: 'daughter' },
			{ relation: '', declaration: 'on' }
		];
		for (const form of forms) {
			const failure = (await call('declareGuardian', { id: owner.id }, form).result).returned as {
				status: number;
			};
			expect(failure.status).toBe(400);
		}
	});

	it('records patient consent by OTP sent to the patient phone (demo code)', async () => {
		const { owner, circleId } = await circleWithoutConsent();
		const send = call('sendPatientOtp', { id: owner.id }, { phone: '98400 12345' });
		expect((await send.result).returned).toEqual({
			step: 'code',
			phone: '+919840012345',
			demo: true
		});
		const cookie = send.event.cookies.get('ct_consent_otp');
		expect(cookie).toMatch(/^\d+\.[0-9a-f]{64}$/);
		// The cookie carries no phone and no code.
		expect(cookie).not.toContain('9840012345');
		expect(cookie).not.toContain('246810');

		const wrong = call(
			'verifyPatientOtp',
			{ id: owner.id },
			{ phone: '+919840012345', code: '000000' },
			{ ct_consent_otp: cookie! }
		);
		expect(((await wrong.result).returned as { status: number }).status).toBe(400);
		// A code for another phone does not match either.
		const otherPhone = call(
			'verifyPatientOtp',
			{ id: owner.id },
			{ phone: '+919840099999', code: '246810' },
			{ ct_consent_otp: cookie! }
		);
		expect(((await otherPhone.result).returned as { status: number }).status).toBe(400);

		const ok = call(
			'verifyPatientOtp',
			{ id: owner.id },
			{ phone: '+919840012345', code: '246810' },
			{ ct_consent_otp: cookie! }
		);
		expect(await ok.result).toMatchObject({ status: 303, location: '/app/onboarding' });
		const [consent] = await db.select().from(careConsent).where(eq(careConsent.circleId, circleId));
		expect(consent).toMatchObject({
			subject: 'patient_self',
			method: 'patient_otp',
			status: 'granted'
		});
	});

	it("refuses the caregiver's own phone, an expired code and a missing cookie", async () => {
		const { owner } = await circleWithoutConsent();
		const own = call('sendPatientOtp', { id: owner.id }, { phone: owner.phoneNumber! });
		expect(((await own.result).returned as { status: number }).status).toBe(400);
		const expired = call(
			'verifyPatientOtp',
			{ id: owner.id },
			{ phone: '+919840012345', code: '246810' },
			{ ct_consent_otp: `${Date.now() - 1000}.${'a'.repeat(64)}` }
		);
		expect(((await expired.result).returned as { status: number }).status).toBe(400);
		const missing = call(
			'verifyPatientOtp',
			{ id: owner.id },
			{ phone: '+919840012345', code: '246810' }
		);
		expect(((await missing.result).returned as { status: number }).status).toBe(400);
	});

	it('limits verification attempts per circle', async () => {
		const { owner } = await circleWithoutConsent();
		const send = call('sendPatientOtp', { id: owner.id }, { phone: '98400 12345' });
		await send.result;
		const cookie = send.event.cookies.get('ct_consent_otp')!;
		const statuses: number[] = [];
		for (let i = 0; i < 6; i++) {
			const attempt = call(
				'verifyPatientOtp',
				{ id: owner.id },
				{ phone: '+919840012345', code: '111111' },
				{ ct_consent_otp: cookie }
			);
			statuses.push(((await attempt.result).returned as { status: number }).status);
		}
		expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
	});

	it('allows only the owner to record consent (contributor 403, outsider 404, signed out 401)', async () => {
		const owner = await createUser(db);
		const contributor = await createUser(db);
		const outsider = await createUser(db);
		const { circle } = await createCircle(db, owner.id);
		await addMember(db, circle.id, contributor.id);
		await createCircle(db, outsider.id);
		const form = { relation: 'son', declaration: 'on' };
		// The owner already has consent from the factory, so a second one conflicts.
		expect(
			(
				(await call('declareGuardian', { id: owner.id }, form).result).returned as {
					status: number;
				}
			).status
		).toBe(409);
		expect((await call('declareGuardian', { id: contributor.id }, form).result).status).toBe(403);
		const loner = await createUser(db);
		expect((await call('declareGuardian', { id: loner.id }, form).result).status).toBe(404);
		expect((await call('declareGuardian', undefined, form).result).status).toBe(401);
	});
});
