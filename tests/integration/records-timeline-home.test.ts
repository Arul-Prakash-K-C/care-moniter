import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '$lib/server/db';
import {
	careDocument,
	careEncounter,
	careMedication,
	careProvider
} from '$lib/server/db/schema/care';
import { load as homeLoad } from '../../src/routes/app/+page.server';
import { load as timelineLoad } from '../../src/routes/app/timeline/+page.server';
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
		await promise;
		return 200;
	} catch (err) {
		return (err as { status?: number }).status ?? 500;
	}
}

let db: Database;
let circleId: string;
const ids = { owner: '', contributor: '', stranger: '' };
const docs = { discharge: '', ct: '', gpNew: '', undated: '', gpOld: '', foreign: '' };

async function doc(
	circle: string,
	title: string,
	documentDate: string | null,
	providerId: string | null,
	status: 'ready' | 'processing' | 'failed' = 'ready'
) {
	const { document } = await createDocument(db, circle, { title, status });
	await db
		.update(careDocument)
		.set({ documentDate, providerId })
		.where(eq(careDocument.id, document.id));
	return document.id;
}

beforeAll(async () => {
	db = await createTestDb();
	const [owner, contributor, stranger, outsider] = await Promise.all([
		createUser(db),
		createUser(db),
		createUser(db),
		createUser(db)
	]);
	Object.assign(ids, { owner: owner.id, contributor: contributor.id, stranger: stranger.id });
	circleId = (await createCircle(db, owner.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	const otherCircle = (await createCircle(db, outsider.id)).circle.id;

	const [hospital, gp] = await db
		.insert(careProvider)
		.values([
			{ circleId, name: 'Hospital A', kind: 'hospital' },
			{ circleId, name: 'GP Clinic B', kind: 'clinic' }
		])
		.returning();
	docs.discharge = await doc(circleId, 'Discharge summary', '2025-03-14', hospital.id);
	docs.ct = await doc(circleId, 'CT report', '2025-03-10', hospital.id);
	docs.gpOld = await doc(circleId, 'GP prescription 1', '2025-04-01', gp.id);
	docs.gpNew = await doc(circleId, 'GP prescription 6', '2026-08-14', gp.id, 'processing');
	docs.undated = await doc(circleId, 'Undated note', null, null, 'failed');
	docs.foreign = await doc(otherCircle, 'Other circle', '2026-01-01', null);

	await db.insert(careEncounter).values({
		circleId,
		providerId: hospital.id,
		kind: 'admission',
		startDate: '2025-03-10',
		endDate: '2025-03-14',
		// A foreign id in the array must not leak the other circle's document.
		documentIds: [docs.discharge, docs.ct, docs.foreign],
		completeness: { diagnosis: true, medication: true, advice: true, follow_up: false }
	});

	// Review queue: a medication (always reviewed), a low-confidence fact, and a verified one.
	await createFact(db, circleId, docs.gpOld, { kind: 'medication', confidence: 0.95 });
	await createFact(db, circleId, docs.gpOld, {
		kind: 'condition',
		confidence: 0.5,
		value: { text_as_written: 'Diabetes' }
	});
	await createFact(db, circleId, docs.gpOld, { kind: 'medication', verification: 'verified' });
	await db
		.insert(careMedication)
		.values({ circleId, genericName: 'metformin', displayName: 'Metformin' });
});

describe('timeline', () => {
	it('orders newest first, undated last, and nests encounter documents', async () => {
		const { items } = await timelineLoad(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(items.map((item) => (item.type === 'encounter' ? 'admission' : item.title))).toEqual([
			'GP prescription 6',
			'GP prescription 1',
			'admission',
			'Undated note'
		]);
		const admission = items[2];
		if (admission.type !== 'encounter') throw new Error('expected an encounter');
		expect(admission.documents.map((d) => d.title)).toEqual(['Discharge summary', 'CT report']);
		expect(admission.documents[0].href).toBe(`/app/documents/${docs.discharge}`);
		expect(admission.gaps).toEqual(['follow_up']);
	});

	it('groups by provider, most recent provider first, no provider last', async () => {
		const { byProvider } = await timelineLoad(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(byProvider.map((group) => group.provider?.name ?? null)).toEqual([
			'GP Clinic B',
			'Hospital A',
			null
		]);
	});

	it('contributor can view; non-member 404; signed out 401', async () => {
		const { items } = await timelineLoad(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(items).toHaveLength(4);
		expect(await statusOf(timelineLoad(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(
			404
		);
		expect(await statusOf(timelineLoad(fakeEvent() as never))).toBe(401);
	});
});

describe('home', () => {
	it('summarises counts and what needs attention', async () => {
		const { home } = await homeLoad(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(home?.patient).toMatchObject({ name: 'S. Raman (synthetic)', sex: 'male' });
		expect(home?.patient?.age).toBeGreaterThan(60);
		expect(home?.counts).toEqual({
			documents: 5,
			processing: 1,
			failed: 1,
			toReview: 2,
			unconfirmedMedicines: 1,
			gaps: 1
		});
		expect(home?.allergiesRecorded).toBe(false);
		expect(home?.gaps[0]).toMatchObject({ gap: 'follow_up', providerName: 'Hospital A' });
	});

	it('contributor sees the same summary', async () => {
		const { home } = await homeLoad(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(home?.counts.documents).toBe(5);
	});

	it('a user with no circle gets 404 (the layout sends them to onboarding); signed out gets 401', async () => {
		expect(await statusOf(homeLoad(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(404);
		expect(await statusOf(homeLoad(fakeEvent() as never))).toBe(401);
	});
});
