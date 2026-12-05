import 'dotenv/config';
import { closeDb, createDb, migrateDb } from '../src/lib/server/db/connection';

// Run before `npm run dev` / `preview`: PGlite on disk allows one process at a time.
const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set.');
	process.exit(1);
}
const db = createDb(url);
await migrateDb(db);
await closeDb(db);
console.log('Migrations applied.');
