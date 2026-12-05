import { error, type RequestEvent } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { getDb, type Database } from '$lib/server/db';
import { requireCircleAccess, type CircleAccess } from '$lib/server/care/access';
import type { Capability } from '$lib/server/care/capabilities';
import { AppError } from '$lib/server/errors';

/**
 * Runs a circle JSON endpoint: checks access (401/404/403 from requireCircleAccess) and turns
 * AppError / ZodError into safe HTTP errors (never internal details).
 */
export async function circleJson<T>(
	event: RequestEvent,
	circleId: string,
	capability: Capability,
	work: (ctx: { db: Database; access: CircleAccess }) => Promise<T>,
	fallbackMessage = 'The request could not be completed.'
) {
	const access = await requireCircleAccess(event, circleId, capability);
	try {
		return await work({ db: getDb(), access });
	} catch (value) {
		if (value instanceof AppError) throw error(value.status, value.safeMessage);
		if (value instanceof ZodError)
			throw error(400, value.issues[0]?.message ?? 'The request was not valid.');
		throw error(500, fallbackMessage);
	}
}
