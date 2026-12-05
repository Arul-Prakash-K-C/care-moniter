import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '$lib/server/db';
import { careAllergy, careCondition, carePatient } from '$lib/server/db/schema/care';
import { actions, load } from '../../src/routes/app/conditions/+page.server';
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
let otherCircleId: string;
const ids = { owner: '', contributor: '', stranger: '', outsider: '' };

const addAllergy = (userId: string | undefined, formData: Record<string, string>) =>
	actions.addAllergy(fakeEvent({ user: userId ? { id: userId } : undefined, formData }) as never);
const confirmNka = (userId: string | undefined) =>
	actions.confirmNoKnownAllergies(
		fakeEvent({ user: userId ? { id: userId } : undefined, formData: {} }) as never
	);
const patientOf = async (circle: string) =>
	(await db.select().from(carePatient).where(eq(carePatient.circleId, circle)))[0];

beforeAll(async () => {
	db = await createTestDb();
	const [owner, contributor, stranger, outsider] = await Promise.all([
		createUser(db),
		createUser(db),
		createUser(db),
		createUser(db)
	]);
	Object.assign(ids, {
		owner: owner.id,
		contributor: contributor.id,
		stranger: stranger.id,
		outsider: outsider.id
	});
	circleId = (await createCircle(db, owner.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	otherCircleId = (await createCircle(db, outsider.id)).circle.id;

	const { document } = await createDocument(db, circleId, { documentDate: '2025-03-14' });
	const fact = await createFact(db, circleId, document.id, {
		kind: 'condition',
		verification: 'verified',
		value: { text_as_written: 'Ischaemic stroke' }
	});
	await db.insert(careCondition).values([
		{
			circleId,
			text: 'Ischaemic stroke',
			firstDocumentedDate: '2025-03-14',
			lastDocumentedDate: '2025-03-14',
			factIds: [fact.id],
			verification: 'verified'
		},
		{ circleId, text: 'Rejected condition', verification: 'rejected' }
	]);
	// A rejected allergy does not count as listed.
	await db.insert(careAllergy).values({
		circleId,
		substance: 'Rejected',
		recordedBy: 'document',
		verification: 'rejected'
	});
});

describe('conditions and allergies', () => {
	it('lists conditions with their source and verification, hiding rejected rows', async () => {
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.canEdit).toBe(true);
		expect(data.conditions).toHaveLength(1);
		expect(data.conditions[0]).toMatchObject({ text: 'Ischaemic stroke', verified: true });
		expect(data.conditions[0].sources[0]).toMatchObject({ pageNo: 1, verified: true });
		expect(data.allergies).toHaveLength(0);
		expect(data.allergyStatus).toBe('none_recorded');
	});

	it('contributor can view but not add an allergy or confirm none (403)', async () => {
		const data = await load(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(data.canEdit).toBe(false);
		expect(await statusOf(addAllergy(ids.contributor, { substance: 'Penicillin' }))).toBe(403);
		expect(await statusOf(confirmNka(ids.contributor))).toBe(403);
	});

	it('non-member gets 404 and signed out gets 401', async () => {
		expect(await statusOf(load(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(404);
		expect(await statusOf(load(fakeEvent() as never))).toBe(401);
		expect(await statusOf(addAllergy(ids.stranger, { substance: 'Penicillin' }))).toBe(404);
		expect(await statusOf(addAllergy(undefined, { substance: 'Penicillin' }))).toBe(401);
		expect(await statusOf(confirmNka(undefined))).toBe(401);
	});

	it('rule: the owner can confirm no known allergies while none are listed', async () => {
		expect(await confirmNka(ids.owner)).toEqual({ confirmed: true });
		expect((await patientOf(circleId)).noKnownAllergiesConfirmedAt).toBeInstanceOf(Date);
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.allergyStatus).toBe('none_confirmed');
		expect(data.noKnownAllergiesConfirmedAt).toBeTruthy();
	});

	it('validates the allergy form', async () => {
		expect(await statusOf(addAllergy(ids.owner, { substance: '   ' }))).toBe(400);
		expect(await statusOf(addAllergy(ids.owner, {}))).toBe(400);
		expect(await statusOf(addAllergy(ids.owner, { substance: 'x'.repeat(201) }))).toBe(400);
		expect(
			await statusOf(addAllergy(ids.owner, { substance: 'Sulfa', reaction: 'y'.repeat(201) }))
		).toBe(400);
	});

	it('rule: adding an allergy records it as caregiver-verified and clears "no known allergies"', async () => {
		expect(await addAllergy(ids.owner, { substance: ' Sulfa drugs ', reaction: 'Rash' })).toEqual({
			added: true
		});
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.allergyStatus).toBe('listed');
		expect(data.allergies[0]).toMatchObject({
			substance: 'Sulfa drugs',
			reaction: 'Rash',
			recordedBy: 'caregiver',
			verified: true
		});
		expect((await patientOf(circleId)).noKnownAllergiesConfirmedAt).toBeNull();
	});

	it('rule: a duplicate allergy is refused (409)', async () => {
		expect(await statusOf(addAllergy(ids.owner, { substance: 'sulfa DRUGS' }))).toBe(409);
	});

	it('rule: "no known allergies" cannot be confirmed while allergies are listed (409)', async () => {
		expect(await statusOf(confirmNka(ids.owner))).toBe(409);
		expect((await patientOf(circleId)).noKnownAllergiesConfirmedAt).toBeNull();
	});

	it("never touches another circle's patient", async () => {
		expect((await patientOf(otherCircleId)).noKnownAllergiesConfirmedAt).toBeNull();
		const rows = await db.select().from(careAllergy).where(eq(careAllergy.circleId, otherCircleId));
		expect(rows).toHaveLength(0);
	});
});
