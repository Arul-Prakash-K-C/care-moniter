import { AppError } from '$lib/server/errors';
import { getServerEnv } from '$lib/server/config/env';
import { createDb, type Database } from './connection';

export type { Database } from './connection';

const globalForDb = globalThis as unknown as { __carethread_db__?: Database };

/** One server-only database entry point. Feature code should receive this dependency. */
export function getDb(): Database {
	if (!globalForDb.__carethread_db__) {
		const { DATABASE_URL } = getServerEnv();
		if (!DATABASE_URL) {
			throw new AppError('INTERNAL_ERROR', 'DATABASE_URL is not configured', {
				safeMessage: 'Database configuration is not available.'
			});
		}
		globalForDb.__carethread_db__ = createDb(DATABASE_URL);
	}
	return globalForDb.__carethread_db__;
}

/** Tests only: route getDb() (and everything built on it, like auth) to a test database. */
export function setDbForTests(db: Database | undefined) {
	globalForDb.__carethread_db__ = db;
}
