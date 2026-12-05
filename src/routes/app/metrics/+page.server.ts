import { actionFailure, requireOwnCircle } from '$lib/server/care/home';
import { cancelTask, loadMetrics, startTask, stopTask } from '$lib/server/care/metrics';
import { getDb } from '$lib/server/db';
import type { RequestEvent } from './$types';

// Task timings hold no health content. Both roles run the demo timings, so writes use
// `note.add` (owner and contributor); there is no metrics capability in MASTER_PROMPT section 5.
export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	return await loadMetrics(db, access.circleId);
};

async function run(
	event: RequestEvent,
	work: (
		db: ReturnType<typeof getDb>,
		access: Awaited<ReturnType<typeof requireOwnCircle>>,
		form: FormData
	) => Promise<unknown>
) {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'note.add');
	const form = await event.request.formData();
	try {
		await work(db, access, form);
		return { saved: true };
	} catch (value) {
		return actionFailure(value);
	}
}

const field = (form: FormData, name: string) => form.get(name) ?? undefined;

export const actions = {
	start: (event) =>
		run(event, (db, access, form) =>
			startTask(db, access, { task: field(form, 'task'), mode: field(form, 'mode') })
		),
	stop: (event) =>
		run(event, (db, access, form) =>
			stopTask(db, access, {
				metricId: field(form, 'metricId'),
				factsFound: field(form, 'factsFound'),
				questionsAsked: field(form, 'questionsAsked'),
				effortRating: field(form, 'effortRating'),
				notes: field(form, 'notes')
			})
		),
	cancel: (event) =>
		run(event, (db, access, form) => cancelTask(db, access, { metricId: field(form, 'metricId') }))
};
