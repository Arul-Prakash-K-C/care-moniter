import dns from 'node:dns';
import { mkdirSync } from 'node:fs';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { PGlite } from '@electric-sql/pglite';
import ws from 'ws';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { authSchema } from './schema/auth';
import { careSchema } from './schema/care';

try {
	dns.setDefaultResultOrder?.('ipv4first');
} catch {
	// Older runtimes without setDefaultResultOrder keep their default lookup order.
}

export const schema = { ...authSchema, ...careSchema };
/** Driver-neutral Drizzle database: Neon in production, PGlite locally and in tests. */
export type Database = PgDatabase<
	PgQueryResultHKT,
	typeof schema,
	ExtractTablesWithRelations<typeof schema>
>;

type Handle = { db: Database; close: () => Promise<void>; kind: 'neon' | 'pglite' };
const handles = new WeakMap<Database, Handle>();

export function isPgliteUrl(databaseUrl: string) {
	return databaseUrl.startsWith('pglite:');
}

/**
 * `pglite:memory` → in-memory; `pglite:<dir>` → on disk (e.g. `pglite:./.data/db`); anything else
 * is a Postgres URL served through the Neon WebSocket pool.
 */
export function createDb(databaseUrl: string): Database {
	if (isPgliteUrl(databaseUrl)) {
		const target = databaseUrl.slice('pglite:'.length);
		if (target !== 'memory') mkdirSync(target, { recursive: true });
		// shortcut: PGlite is single-connection and in-process, fine for dev/tests/e2e only; production uses Neon.
		const client = target === 'memory' ? new PGlite() : new PGlite(target);
		const db = drizzlePglite(client, { schema }) as unknown as Database;
		handles.set(db, { db, kind: 'pglite', close: () => client.close() });
		return db;
	}

	// The HTTP driver is intentionally not used: it cannot run interactive transactions.
	neonConfig.webSocketConstructor = ws;
	const pool = new Pool({
		connectionString: databaseUrl,
		max: 10,
		idleTimeoutMillis: 60000,
		connectionTimeoutMillis: 15000
	});
	// Idle connections dropped by Neon are replaced by the pool; only unexpected errors are logged.
	pool.on('error', (err: unknown) => {
		const msg = (err as Error)?.message || String(err);
		if (
			/Connection terminated|connection reset|WebSocket was closed|timeout exceeded|ENOTFOUND|getaddrinfo/.test(
				msg
			)
		)
			return;
		console.warn('[DB Pool Warning]', (err as Error)?.name ?? 'Error');
	});
	const db = drizzleNeon(pool, { schema }) as unknown as Database;
	handles.set(db, { db, kind: 'neon', close: () => pool.end() });
	return db;
}

/** Applies ./drizzle migrations with the migrator that matches the driver. */
export async function migrateDb(db: Database, migrationsFolder = './drizzle') {
	const handle = handles.get(db);
	if (!handle) throw new Error('Unknown database handle.');
	if (handle.kind === 'pglite')
		await migratePglite(db as unknown as PgliteDatabase<typeof schema>, { migrationsFolder });
	else await migrateNeon(db as unknown as Parameters<typeof migrateNeon>[0], { migrationsFolder });
}

export async function closeDb(db: Database) {
	await handles.get(db)?.close();
}
