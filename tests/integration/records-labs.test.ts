import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '$lib/server/db';
import { careLabResult } from '$lib/server/db/schema/care';
import { load } from '../../src/routes/app/labs/+page.server';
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

async function result(
	circle: string,
	testName: string,
	normalisedTest: string,
	value: string,
	unit: string | null,
	sampleDate: string | null,
	verification: 'auto' | 'verified' | 'rejected' = 'auto'
) {
	const { document } = await createDocument(db, circle, {
		documentType: 'lab_report',
		documentDate: sampleDate ?? undefined,
		title: 'Lab report',
		pages: 2
	});
	const fact = await createFact(db, circle, document.id, {
		kind: 'lab_result',
		pageNo: 2,
		verification,
		value: { test_as_written: testName, value, unit, sample_date: sampleDate }
	});
	await db.insert(careLabResult).values({
		circleId: circle,
		testName,
		normalisedTest,
		value,
		unit,
		referenceRangeText: '4.0 - 5.6',
		flagAsPrinted: value === '7.4' ? 'H' : null,
		sampleDate,
		factId: fact.id
	});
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

	await result(circleId, 'HbA1c', 'hba1c', '7.4', '%', '2026-10-02', 'verified');
	await result(circleId, 'HbA1c', 'hba1c', '6.8', '%', '2025-04-10');
	await result(circleId, 'Glycated Hb', 'hba1c', '7.1', '%', '2026-01-15');
	await result(circleId, 'HbA1c', 'hba1c', '9.9', '%', '2026-05-01', 'rejected');
	await result(circleId, 'Creatinine', 'creatinine', '1.1', 'mg/dL', '2025-04-10');
	await result(circleId, 'Creatinine', 'creatinine', '97', 'umol/L', '2026-10-02');
	const otherCircle = (await createCircle(db, outsider.id)).circle.id;
	await result(otherCircle, 'HbA1c', 'hba1c', '5.0', '%', '2026-10-01');
});

describe('labs load', () => {
	it('groups results by test, oldest first, values and flags as printed', async () => {
		const { tests } = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(tests.map((test) => test.normalisedTest)).toEqual(['creatinine', 'hba1c']);
		const hba1c = tests[1];
		expect(hba1c.results.map((r) => r.value)).toEqual(['6.8', '7.1', '7.4']);
		expect(hba1c.results[2]).toMatchObject({
			flagAsPrinted: 'H',
			referenceRangeText: '4.0 - 5.6',
			verified: true
		});
		expect(hba1c.results[0].verified).toBe(false);
		expect(hba1c.results[0].source?.href).toMatch(/^\/app\/documents\/[0-9a-f-]+\?page=2$/);
	});

	it('hides rejected facts and other circles’ results', async () => {
		const { tests } = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		const values = tests.flatMap((test) => test.results.map((r) => r.value));
		expect(values).not.toContain('9.9');
		expect(values).not.toContain('5.0');
	});

	it('computes the trend from earliest to latest; mixed units are not comparable', async () => {
		const { tests } = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		const [creatinine, hba1c] = tests;
		expect(hba1c.trend).toMatchObject({ direction: 'increased', change: 0.6, unit: '%' });
		expect(hba1c.trend.points).toHaveLength(3);
		expect(creatinine.trend.direction).toBe('not_comparable');
	});

	it('contributor can view; non-member 404; signed out 401', async () => {
		const { tests } = await load(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(tests).toHaveLength(2);
		expect(await statusOf(load(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(404);
		expect(await statusOf(load(fakeEvent() as never))).toBe(401);
	});
});
