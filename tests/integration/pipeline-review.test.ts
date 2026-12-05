import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careDocument,
	careEncounter,
	careFact,
	careMedication
} from '$lib/server/db/schema/care';
import { mapExtraction } from '$lib/server/care/extraction-mapper';
import type { ExtractedFact } from '$lib/types/care';
import { actions, load } from '../../src/routes/app/review/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createDocument, createUser } from '../helpers/factories';

vi.mock('$env/dynamic/private', () => ({ env: { DEMO_MODE: 'false' } }));

let db: Database;
let circleId: string;
let documentId: string;
const users = { owner: '', contributor: '', outsider: '' };
const factIds: Record<string, string> = {};

async function outcome(promise: Promise<unknown>) {
	try {
		return { value: (await promise) as Record<string, unknown>, status: 200 };
	} catch (thrown) {
		return {
			value: thrown as Record<string, unknown>,
			status: (thrown as { status?: number }).status ?? 500
		};
	}
}

const factsToMap: ExtractedFact[] = [
	{
		kind: 'medication',
		page: 1,
		sourceQuote: 'Tab. Atorva 10 mg HS',
		confidence: 0.9,
		value: { name_as_written: 'Tab. Atorva', strength: '10 mg', frequency: 'HS' }
	},
	{
		kind: 'allergy',
		page: 1,
		sourceQuote: 'Allergy: sulfa drugs (rash)',
		confidence: 0.95,
		value: { substance_as_written: 'Sulfa drugs', reaction_as_written: 'rash' }
	},
	{ kind: 'unreadable', page: 2, sourceQuote: '', confidence: 0.1, value: { unreadable: true } },
	{
		kind: 'follow_up',
		page: 2,
		sourceQuote: 'Review in 4 weeks',
		confidence: 0.6,
		value: { text: 'Review in 4 weeks' }
	},
	{
		kind: 'condition',
		page: 1,
		sourceQuote: 'Type 2 diabetes',
		confidence: 0.95,
		value: { text_as_written: 'Type 2 diabetes' }
	}
];

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const outsider = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
	await createCircle(db, outsider.id);
	await addMember(db, circleId, contributor.id, 'contributor');
	Object.assign(users, { owner: owner.id, contributor: contributor.id, outsider: outsider.id });
	const { document } = await createDocument(db, circleId, {
		documentType: 'consultation_note',
		documentDate: '2025-06-12',
		pages: 2,
		status: 'needs_review'
	});
	documentId = document.id;
	const { facts } = await mapExtraction(
		db,
		{
			circleId,
			documentId,
			documentType: 'consultation_note',
			documentDate: '2025-06-12',
			providerId: null
		},
		factsToMap
	);
	for (const fact of facts) factIds[fact.kind] = fact.id;
});

function decide(
	action: 'verify' | 'correct' | 'reject',
	userId: string | undefined,
	fields: Record<string, string>
) {
	return outcome(
		actions[action](
			fakeEvent({ user: userId ? { id: userId } : undefined, formData: fields }) as never
		)
	);
}

describe('review queue', () => {
	it('queues medicines, allergies, unreadable and low-confidence facts only', async () => {
		const data = (await load(fakeEvent({ user: { id: users.owner } }) as never)) as {
			items: Array<{ kind: string; pageId: string | null }>;
			canVerify: boolean;
		};
		expect(data.items.map((item) => item.kind).sort()).toEqual([
			'allergy',
			'follow_up',
			'medication',
			'unreadable'
		]);
		expect(data.items.every((item) => item.pageId)).toBe(true);
		expect(data.canVerify).toBe(true);
	});

	it('lets a contributor see but not act; 404 for non-members, 401 signed out', async () => {
		const data = (await load(fakeEvent({ user: { id: users.contributor } }) as never)) as {
			canVerify: boolean;
		};
		expect(data.canVerify).toBe(false);
		expect((await decide('verify', users.contributor, { factId: factIds.allergy })).status).toBe(
			403
		);
		const stranger = await createUser(db);
		expect((await outcome(load(fakeEvent({ user: { id: stranger.id } }) as never))).status).toBe(
			404
		);
		expect((await outcome(load(fakeEvent() as never))).status).toBe(401);
		expect((await decide('verify', undefined, { factId: factIds.allergy })).status).toBe(401);
		// Another circle's owner cannot touch this circle's fact.
		const foreign = await decide('verify', users.outsider, { factId: factIds.allergy });
		expect((foreign.value as { status: number }).status).toBe(404);
	});

	it('verifies a fact and its allergy row', async () => {
		const result = await decide('verify', users.owner, { factId: factIds.allergy });
		expect(result.value).toEqual({ factId: factIds.allergy, done: 'verify' });
		const [fact] = await db.select().from(careFact).where(eq(careFact.id, factIds.allergy));
		expect(fact).toMatchObject({ verification: 'verified', verifiedBy: users.owner });
		const [allergy] = await db.select().from(careAllergy).where(eq(careAllergy.circleId, circleId));
		expect(allergy.verification).toBe('verified');
	});

	it('corrects a medicine, keeping the first extracted value', async () => {
		await decide('correct', users.owner, {
			factId: factIds.medication,
			'value.name_as_written': 'Tab. Atorva',
			'value.strength': '20 mg',
			'value.frequency': 'HS'
		});
		await decide('correct', users.owner, {
			factId: factIds.medication,
			'value.name_as_written': 'Tab. Atorva',
			'value.strength': '40 mg',
			'value.frequency': 'HS'
		});
		const [fact] = await db.select().from(careFact).where(eq(careFact.id, factIds.medication));
		expect(fact.verification).toBe('corrected');
		expect(fact.value).toEqual({
			name_as_written: 'Tab. Atorva',
			strength: '40 mg',
			frequency: 'HS'
		});
		expect(fact.originalValue).toEqual({
			name_as_written: 'Tab. Atorva',
			strength: '10 mg',
			frequency: 'HS'
		});
		const medications = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.circleId, circleId));
		expect(medications).toHaveLength(1);
		expect(medications[0]).toMatchObject({
			genericName: 'atorvastatin',
			strength: '40 mg',
			factIds: [factIds.medication]
		});
	});

	it('refuses a correction without the required field', async () => {
		const result = await decide('correct', users.owner, {
			factId: factIds.follow_up,
			'value.text': '  '
		});
		expect((result.value as { status: number }).status).toBe(400);
		const bad = await decide('correct', users.owner, { factId: 'not-a-uuid' });
		expect((bad.value as { status: number }).status).toBe(400);
	});

	it('rejects a fact and updates the encounter completeness', async () => {
		let [encounter] = await db
			.select()
			.from(careEncounter)
			.where(eq(careEncounter.circleId, circleId));
		expect(encounter.completeness?.follow_up).toBe(true);
		await decide('reject', users.owner, { factId: factIds.follow_up });
		[encounter] = await db.select().from(careEncounter).where(eq(careEncounter.circleId, circleId));
		expect(encounter.completeness?.follow_up).toBe(false);
		const [fact] = await db.select().from(careFact).where(eq(careFact.id, factIds.follow_up));
		expect(fact.verification).toBe('rejected');
	});

	it('turns an unreadable line into what the owner reads, then the document is ready', async () => {
		await decide('correct', users.owner, {
			factId: factIds.unreadable,
			kind: 'medication',
			'value.name_as_written': 'Tab. Ecosprin',
			'value.strength': '75 mg'
		});
		const [fact] = await db.select().from(careFact).where(eq(careFact.id, factIds.unreadable));
		expect(fact).toMatchObject({
			kind: 'medication',
			verification: 'corrected',
			originalValue: { unreadable: true }
		});
		const aspirin = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.genericName, 'aspirin'));
		expect(aspirin[0]?.isBloodThinning).toBe(true);
		const [document] = await db.select().from(careDocument).where(eq(careDocument.id, documentId));
		expect(document.status).toBe('ready');
		const data = (await load(fakeEvent({ user: { id: users.owner } }) as never)) as {
			items: unknown[];
		};
		expect(data.items).toHaveLength(0);
	});

	it('removes a rejected medicine from the medicines list', async () => {
		await decide('reject', users.owner, { factId: factIds.medication });
		const medications = await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.genericName, 'atorvastatin'));
		expect(medications).toHaveLength(0);
	});
});
