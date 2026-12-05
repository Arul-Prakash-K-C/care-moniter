import { fail } from '@sveltejs/kit';
import type { RequestEvent } from './$types';
import { getDb } from '$lib/server/db';
import { AppError } from '$lib/server/errors';
import { can } from '$lib/server/care/capabilities';
import {
	listReviewQueue,
	requireMyCircle,
	reviewFact,
	reviewInput
} from '$lib/server/care/documents';

export const load = async (event) => {
	const access = await requireMyCircle(event, 'record.view');
	return {
		items: await listReviewQueue(getDb(), access.circleId),
		canVerify: can(access.role, 'fact.verify')
	};
};

/** verify / correct / reject share one handler; the decision comes from the action name. */
function decide(decision: 'verify' | 'correct' | 'reject') {
	return async (event: RequestEvent) => {
		const access = await requireMyCircle(event, 'fact.verify');
		const form = await event.request.formData();
		const value: Record<string, string> = {};
		for (const [key, entry] of form)
			if (key.startsWith('value.') && typeof entry === 'string') value[key.slice(6)] = entry;
		const parsed = reviewInput.safeParse({
			decision,
			factId: form.get('factId'),
			...(decision === 'correct' ? { kind: form.get('kind') || undefined, value } : {})
		});
		if (!parsed.success)
			return fail(400, {
				factId: String(form.get('factId') ?? ''),
				message: 'Please check the form.'
			});
		try {
			await reviewFact(getDb(), access, parsed.data);
		} catch (error) {
			if (error instanceof AppError)
				return fail(error.status, { factId: parsed.data.factId, message: error.safeMessage });
			throw error;
		}
		return { factId: parsed.data.factId, done: decision };
	};
}

export const actions = {
	verify: decide('verify'),
	correct: decide('correct'),
	reject: decide('reject')
};
