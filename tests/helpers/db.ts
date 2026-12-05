import { createDb, migrateDb, type Database } from '$lib/server/db/connection';
import { setDbForTests } from '$lib/server/db';

/**
 * A fresh, migrated in-memory PGlite database, also installed as getDb() so code under test
 * (access checks, auth, services) uses it. Call once per test file in beforeAll.
 */
export async function createTestDb(): Promise<Database> {
	const db = createDb('pglite:memory');
	await migrateDb(db);
	setDbForTests(db);
	return db;
}
