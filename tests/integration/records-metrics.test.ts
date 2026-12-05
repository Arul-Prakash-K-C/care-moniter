import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '$lib/server/db';
import { careTaskMetric } from '$lib/server/db/schema/care';
import { actions, load } from '../../src/routes/app/metrics/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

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
let foreignMetric: string;
const ids = { owner: '', contributor: '', stranger: '' };

const act = (
	name: 'start' | 'stop' | 'cancel',
	userId: string | undefined,
	formData: Record<string, string>
) => actions[name](fakeEvent({ user: userId ? { id: userId } : undefined, formData }) as never);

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
	const [row] = await db
		.insert(careTaskMetric)
		.values({ circleId: otherCircle, task: 'build_brief', mode: 'paper', startedAt: new Date() })
		.returning();
	foreignMetric = row.id;
});

describe('metrics timers', () => {
	it('validates the start form', async () => {
		expect(await statusOf(act('start', ids.owner, { task: 'nap', mode: 'paper' }))).toBe(400);
		expect(await statusOf(act('start', ids.owner, { task: 'build_brief' }))).toBe(400);
	});

	it('starts one timer at a time', async () => {
		expect(await act('start', ids.owner, { task: 'build_brief', mode: 'paper' })).toEqual({
			saved: true
		});
		expect(
			await statusOf(act('start', ids.contributor, { task: 'build_brief', mode: 'app' }))
		).toBe(409);
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.running).toMatchObject({ task: 'build_brief', mode: 'paper' });
	});

	it('validates the stop form', async () => {
		const { running } = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		const base = { metricId: running!.id, factsFound: '5', questionsAsked: '2', effortRating: '3' };
		expect(await statusOf(act('stop', ids.owner, { ...base, effortRating: '0' }))).toBe(400);
		expect(await statusOf(act('stop', ids.owner, { ...base, effortRating: '6' }))).toBe(400);
		expect(await statusOf(act('stop', ids.owner, { ...base, factsFound: '' }))).toBe(400);
		expect(await statusOf(act('stop', ids.owner, { ...base, questionsAsked: '-1' }))).toBe(400);
		expect(await statusOf(act('stop', ids.owner, { ...base, factsFound: '2.5' }))).toBe(400);
		expect(await statusOf(act('stop', ids.owner, { ...base, notes: 'n'.repeat(501) }))).toBe(400);
	});

	it('stops a timer, records the results and adds it to the comparison', async () => {
		const { running } = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		// Backdate the start so the duration is known.
		await db
			.update(careTaskMetric)
			.set({ startedAt: new Date(Date.now() - 90_000) })
			.where(eq(careTaskMetric.id, running!.id));
		expect(
			await act('stop', ids.owner, {
				metricId: running!.id,
				factsFound: '4',
				questionsAsked: '3',
				effortRating: '4',
				notes: 'Searched two folders'
			})
		).toEqual({ saved: true });
		const data = await load(fakeEvent({ user: { id: ids.owner } }) as never);
		expect(data.running).toBeNull();
		expect(data.runs[0]).toMatchObject({ factsFound: 4, questionsAsked: 3, effortRating: 4 });
		expect(data.runs[0].seconds).toBeGreaterThanOrEqual(89);
		const row = data.summary.find((s) => s.task === 'build_brief' && s.mode === 'paper');
		expect(row).toMatchObject({ runs: 1, averageFactsFound: 4, averageEffort: 4 });
		// A stopped timer cannot be stopped again.
		expect(
			await statusOf(
				act('stop', ids.owner, {
					metricId: running!.id,
					factsFound: '1',
					questionsAsked: '1',
					effortRating: '1'
				})
			)
		).toBe(404);
	});

	it('contributor can run and discard a timer', async () => {
		await act('start', ids.contributor, { task: 'find_five_facts', mode: 'app' });
		const { running } = await load(fakeEvent({ user: { id: ids.contributor } }) as never);
		expect(await act('cancel', ids.contributor, { metricId: running!.id })).toEqual({
			saved: true
		});
		expect((await load(fakeEvent({ user: { id: ids.owner } }) as never)).running).toBeNull();
	});

	it("cannot stop or discard another circle's timer (404)", async () => {
		const form = {
			metricId: foreignMetric,
			factsFound: '1',
			questionsAsked: '1',
			effortRating: '1'
		};
		expect(await statusOf(act('stop', ids.owner, form))).toBe(404);
		expect(await statusOf(act('cancel', ids.owner, { metricId: foreignMetric }))).toBe(404);
		const [row] = await db
			.select()
			.from(careTaskMetric)
			.where(eq(careTaskMetric.id, foreignMetric));
		expect(row.endedAt).toBeNull();
	});

	it('non-member gets 404, signed out gets 401', async () => {
		expect(await statusOf(load(fakeEvent({ user: { id: ids.stranger } }) as never))).toBe(404);
		expect(await statusOf(load(fakeEvent() as never))).toBe(401);
		expect(await statusOf(act('start', ids.stranger, { task: 'build_brief', mode: 'app' }))).toBe(
			404
		);
		expect(await statusOf(act('start', undefined, { task: 'build_brief', mode: 'app' }))).toBe(401);
	});
});
