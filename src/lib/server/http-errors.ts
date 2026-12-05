import { error } from '@sveltejs/kit';
import { AppError } from '$lib/server/errors';

/**
 * Runs page-load work and turns expected domain errors (not allowed, not found, …) into the
 * matching HTTP error page instead of a generic 500.
 */
export async function loadOrHttpError<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (err) {
		if (err instanceof AppError) throw error(err.status, err.safeMessage);
		throw err;
	}
}
