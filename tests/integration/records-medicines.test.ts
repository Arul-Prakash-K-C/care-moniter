import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '$lib/server/db';
import {
	careAuditEvent,
	careDocument,
	careFact,
	careMedication,
	careProvider
} from '$lib/server/db/schema/care';
import { actions, load } from '../../src/routes/app/medicines/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import {
	addMember,
	createCircle,
	createDocument,
	createFact,
	createUser
} from '../helpers/factories';

async function statusOf(promise: Promise<unknown>) {
	try {
		const result = (await promise) as { status?: number } | undefined;
		return result && typeof result.status === 'number' ? result.status : 200;
	} catch (err) {
		return (err as { status?: number }).status ?? 500;
	}
}

let db: Database;
let circleId: string;
const ids = { owner: '', contributor: '', removed: '', outsider: '', stranger: '' };
const med = { clopidogrel: '', metformin: '', hidden: '' };
let outsiderMed = '';

async function provider(circle: string, name: string) {
	const [row] = await db
		.insert(careProvider)
		.values({ circleId: circle, name, kind: 'clinic' })
		.returning();
	return row.id;
}

async function prescription(circle: string, providerId: string | null, date: string, drug: string) {
	const { document } = await createDocument(db, circle, {
		documentType: 'prescription',
		documentDate: date,
		title: 'Prescription'
	});
	await db.update(careDocument).set({ providerId }).where(eq(careDocument.id, document.id));
	const fact = await createFact(db, circle, document.id, {
		value: { name_as_written: drug, strength: '75 mg' }
	});
	return { documentId: document.id, factId: fact.id };
}

beforeAll(async () => {
	db = await createTestDb();
	const [owner, contributor, removed, outsider, stranger] = await Promise.all([
		createUser(db),
		createUser(db),
		createUser(db),
		createUser(db),
		createUser(db)
	]);
	Object.assign(ids, {
		owner: owner.id,
		contributor: contributor.id,
		removed: removed.id,
		outsider: outsider.id,
		stranger: stranger.id
	});
	circleId = (await createCircle(db, owner.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	await addMember(db, circleId, removed.id, 'contributor', 'removed');

	const neuro = await provider(circleId, 'Neurologist C');
	const gp = await provider(circleId, 'GP Clinic B');
	const neuroRx = await prescription(circleId, neuro, '2025-06-12', 'Clopidogrel');
	const gpOldRx = await prescription(circleId, gp, '2025-04-01', 'Clopidogrel');
	const gpNewRx = await prescription(circleId, gp, '2026-08-14', 'Metformin');
	const rejectedRx = await prescription(circleId, gp, '2025-05-01', 'Rejected drug');
	await db
		.update(careFact)
		.set({ verification: 'rejected' })
		.where(eq(careFact.id, rejectedRx.factId));

	const inserted = await db
		.insert(careMedication)
		.values([
			{
				circleId,
				genericName: 'metformin',
				displayName: 'Metformin',
				factIds: [gpNewRx.factId]
			},
			{
				circleId,
				genericName: 'clopidogrel',
				displayName: 'Clopidogrel',
				isBloodThinning: true,
				factIds: [neuroRx.factId, gpOldRx.factId]
			},
			{ circleId, genericName: 'zzz', displayName: 'Rejected drug', factIds: [rejectedRx.factId] }
		])
		.returning();
	med.metformin = inserted[0].id;
	med.clopidogrel = inserted[1].id;
	med.hidden = inserted[2].id;

	const outsiderCircle = (await createCircle(db, outsider.id)).circle.id;
	const [row] = await db
		.insert(careMedication)
		.values({ circleId: outsiderCircle, genericName: 'aspirin', displayName: 'Aspirin' })
		.returning();
	outsiderMed = row.id;
});

describe('medicines load', () => {
	it('lists blood-thinning medicines first, with record notes and sources', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.canEdit).toBe(true);
		expect(data.medicines.map((m) => m.displayName)).toEqual(['Clopidogrel', 'Metformin']);
		const clopidogrel = data.medicines[0];
		expect(clopidogrel.sources).toHaveLength(2);
		expect(clopidogrel.sources[0].href).toMatch(/^\/app\/documents\/[0-9a-f-]+\?page=1$/);
		expect(clopidogrel.verified).toBe(false);
	});

	it('rule: new medicines stay unconfirmed and are never auto-stopped', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.medicines.every((m) => m.status === 'unconfirmed')).toBe(true);
	});

	it('rule: "On latest prescription from" for a provider whose latest lists it', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		const [clopidogrel, metformin] = data.medicines;
		expect(clopidogrel.notes).toContainEqual(
			expect.objectContaining({
				kind: 'on_latest',
				providerName: 'Neurologist C',
				date: '2025-06-12'
			})
		);
		expect(metformin.notes).toEqual([
			expect.objectContaining({
				kind: 'on_latest',
				providerName: 'GP Clinic B',
				date: '2026-08-14'
			})
		]);
	});

	it('rule: "Not on the newer prescription from" when a newer prescription omits it', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.medicines[0].notes).toContainEqual(
			expect.objectContaining({
				kind: 'not_on_newer',
				providerName: 'GP Clinic B',
				date: '2026-08-14'
			})
		);
	});

	it('rule: the same generic from two providers says "Listed by 2 providers"', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.medicines[0].notes).toContainEqual({ kind: 'listed_by_providers', count: 2 });
		expect(data.medicines[1].notes.some((n) => n.kind === 'listed_by_providers')).toBe(false);
	});

	it('hides a medicine whose only source fact was rejected', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.medicines.some((m) => m.id === med.hidden)).toBe(false);
	});

	it('contributor can view but not edit', async () => {
		const data = await load(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(data.medicines).toHaveLength(2);
		expect(data.canEdit).toBe(false);
	});

	it('non-member and removed member get 404, signed out gets 401', async () => {
		expect(await statusOf(load(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(404);
		expect(await statusOf(load(fakeEvent({ user: { id: ids.removed } }) as never))).toBe(404);
		expect(await statusOf(load(fakeEvent() as never))).toBe(401);
	});
});

describe('setStatus action', () => {
	const submit = (userId: string | undefined, formData: Record<string, string>) =>
		actions.setStatus(fakeEvent({ user: userId ? { id: userId } : undefined, formData }) as never);

	it('rule: only the owner sets taking or stopped, and it is audited', async () => {
		const result = await submit(ids.owner, { medicationId: med.clopidogrel, status: 'taking' });
		expect(result).toEqual({ saved: med.clopidogrel });
		const [row] = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.id, med.clopidogrel));
		expect(row.status).toBe('taking');
		expect(row.statusSetBy).toBe(ids.owner);
		const audit = await db
			.select()
			.from(careAuditEvent)
			.where(
				and(
					eq(careAuditEvent.eventType, 'medication_status_set'),
					eq(careAuditEvent.resourceId, row.id)
				)
			);
		expect(audit[0].metadata).toEqual({ status: 'taking' });

		await submit(ids.owner, { medicationId: med.clopidogrel, status: 'stopped' });
		const [after] = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.id, med.clopidogrel));
		expect(after.status).toBe('stopped');
	});

	it('contributor gets 403', async () => {
		expect(
			await statusOf(submit(ids.contributor, { medicationId: med.metformin, status: 'taking' }))
		).toBe(403);
	});

	it('rejects a status other than taking or stopped, and a bad id', async () => {
		expect(
			await statusOf(submit(ids.owner, { medicationId: med.metformin, status: 'unconfirmed' }))
		).toBe(400);
		expect(await statusOf(submit(ids.owner, { medicationId: 'nope', status: 'taking' }))).toBe(400);
	});

	it("cannot change another circle's medicine (404), and it stays unchanged", async () => {
		expect(await statusOf(submit(ids.owner, { medicationId: outsiderMed, status: 'taking' }))).toBe(
			404
		);
		const [row] = await db.select().from(careMedication).where(eq(careMedication.id, outsiderMed));
		expect(row.status).toBe('unconfirmed');
	});

	it('non-member gets 404, signed out gets 401', async () => {
		expect(
			await statusOf(submit(ids.stranger, { medicationId: med.metformin, status: 'taking' }))
		).toBe(404);
		expect(
			await statusOf(submit(undefined, { medicationId: med.metformin, status: 'taking' }))
		).toBe(401);
	});
});
