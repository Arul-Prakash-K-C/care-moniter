import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { getDb } from '$lib/server/db';
import pkg from '../../../../package.json' with { type: 'json' };

// No data, no configuration details: database reachability and build version only.
export const GET = async () => {
	let database: 'ok' | 'unreachable' = 'ok';
	try {
		await getDb().execute(sql`select 1`);
	} catch {
		database = 'unreachable';
	}
	return json(
		{ status: database === 'ok' ? 'ok' : 'degraded', database, version: pkg.version },
		{ status: database === 'ok' ? 200 : 503, headers: { 'cache-control': 'no-store' } }
	);
};
