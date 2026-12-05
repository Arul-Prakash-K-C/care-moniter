import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '$lib/server/db';
import { careTaskMetric } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import type { CircleAccess } from './access';

// MASTER_PROMPT section 11, /app/metrics: timed demo tasks, paper vs app. No health content.

export const metricTasks = ['build_brief', 'find_five_facts'] as const;
export const metricModes = ['paper', 'app'] as const;
export type MetricTask = (typeof metricTasks)[number];
export type MetricMode = (typeof metricModes)[number];

/** Whole seconds between start and end; null while the timer runs. */
export function durationSeconds(startedAt: Date, endedAt: Date | null) {
	if (!endedAt) return null;
	return Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000));
}

type Run = {
	task: MetricTask;
	mode: MetricMode;
	startedAt: Date;
	endedAt: Date | null;
	factsFound: number | null;
	questionsAsked: number | null;
	effortRating: number | null;
};

const average = (values: Array<number | null>) => {
	const present = values.filter((value): value is number => value !== null);
	if (!present.length) return null;
	return Math.round((present.reduce((sum, value) => sum + value, 0) / present.length) * 10) / 10;
};

/** One comparison row per task and mode, finished runs only. */
export function summariseRuns(runs: Run[]) {
	return metricTasks.flatMap((task) =>
		metricModes.map((mode) => {
			const done = runs.filter((run) => run.task === task && run.mode === mode && run.endedAt);
			return {
				task,
				mode,
				runs: done.length,
				averageSeconds: average(done.map((run) => durationSeconds(run.startedAt, run.endedAt))),
				averageFactsFound: average(done.map((run) => run.factsFound)),
				averageQuestions: average(done.map((run) => run.questionsAsked)),
				averageEffort: average(done.map((run) => run.effortRating))
			};
		})
	);
}

export async function loadMetrics(db: Database, circleId: string) {
	const runs = await db
		.select()
		.from(careTaskMetric)
		.where(eq(careTaskMetric.circleId, circleId))
		.orderBy(desc(careTaskMetric.startedAt));
	const running = runs.find((run) => !run.endedAt) ?? null;
	return {
		running: running
			? {
					id: running.id,
					task: running.task,
					mode: running.mode,
					startedAt: running.startedAt.toISOString()
				}
			: null,
		runs: runs
			.filter((run) => run.endedAt)
			.slice(0, 20)
			.map((run) => ({
				id: run.id,
				task: run.task,
				mode: run.mode,
				startedAt: run.startedAt.toISOString(),
				seconds: durationSeconds(run.startedAt, run.endedAt),
				factsFound: run.factsFound,
				questionsAsked: run.questionsAsked,
				effortRating: run.effortRating
			})),
		summary: summariseRuns(runs)
	};
}

function check<T>(schema: z.ZodType<T>, input: unknown) {
	const parsed = schema.safeParse(input);
	if (!parsed.success)
		throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
	return parsed.data;
}

export const startInput = z.object({
	task: z.enum(metricTasks, { message: 'Choose a task.' }),
	mode: z.enum(metricModes, { message: 'Choose paper or app.' })
});

/** One timer at a time per circle, so a forgotten timer cannot skew the table unseen. */
export async function startTask(
	db: Database,
	access: CircleAccess,
	input: unknown,
	now = new Date()
) {
	const { task, mode } = check(startInput, input);
	const [running] = await db
		.select({ id: careTaskMetric.id })
		.from(careTaskMetric)
		.where(and(eq(careTaskMetric.circleId, access.circleId), isNull(careTaskMetric.endedAt)))
		.limit(1);
	if (running) throw new AppError('CONFLICT', 'A timer is already running. Stop it first.');
	const [row] = await db
		.insert(careTaskMetric)
		.values({ circleId: access.circleId, task, mode, startedAt: now })
		.returning({ id: careTaskMetric.id });
	return row;
}

/** A form number; an empty field is missing, not zero. */
const formNumber = (schema: z.ZodNumber) =>
	z.preprocess(
		(value) => (typeof value === 'string' ? (value.trim() ? Number(value) : undefined) : value),
		schema
	);

const count = (label: string, max: number) =>
	formNumber(
		z
			.number({ message: `Enter ${label.toLowerCase()} as a number.` })
			.int(`Enter ${label.toLowerCase()} as a whole number.`)
			.min(0, `${label} cannot be negative.`)
			.max(max, `${label} must be ${max} or fewer.`)
	);

export const stopInput = z.object({
	metricId: z.string().uuid('Choose a timer.'),
	factsFound: count('Facts found', 50),
	questionsAsked: count('Questions asked', 100),
	effortRating: formNumber(
		z
			.number({ message: 'Choose an effort rating from 1 to 5.' })
			.int('Choose an effort rating from 1 to 5.')
			.min(1, 'Choose an effort rating from 1 to 5.')
			.max(5, 'Choose an effort rating from 1 to 5.')
	),
	notes: z
		.string()
		.trim()
		.max(500, 'Keep notes under 500 characters.')
		.optional()
		.transform((value) => value || null)
});

export async function stopTask(
	db: Database,
	access: CircleAccess,
	input: unknown,
	now = new Date()
) {
	const { metricId, ...results } = check(stopInput, input);
	const [row] = await db
		.update(careTaskMetric)
		.set({ endedAt: now, ...results })
		.where(
			and(
				eq(careTaskMetric.id, metricId),
				eq(careTaskMetric.circleId, access.circleId),
				isNull(careTaskMetric.endedAt)
			)
		)
		.returning();
	if (!row) throw new AppError('NOT_FOUND', 'That timer was not found or has already stopped.');
	return { id: row.id, seconds: durationSeconds(row.startedAt, now) };
}

/** Throws away a running timer (started by mistake). */
export async function cancelTask(db: Database, access: CircleAccess, input: unknown) {
	const { metricId } = check(stopInput.pick({ metricId: true }), input);
	const [row] = await db
		.delete(careTaskMetric)
		.where(
			and(
				eq(careTaskMetric.id, metricId),
				eq(careTaskMetric.circleId, access.circleId),
				isNull(careTaskMetric.endedAt)
			)
		)
		.returning({ id: careTaskMetric.id });
	if (!row) throw new AppError('NOT_FOUND', 'That timer was not found or has already stopped.');
	return row;
}
