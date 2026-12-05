import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../../drizzle/', import.meta.url);
const migrations = readdirSync(dir).filter((name) => /^\d{4}_.*\.sql$/.test(name));

describe('row level security', () => {
	it('has migrations to check', () => expect(migrations.length).toBeGreaterThan(0));

	it('enables RLS on every table in the migration that creates it, with no permissive policy', () => {
		for (const name of migrations) {
			const sql = readFileSync(new URL(name, dir), 'utf8');
			expect(sql, `${name} has a permissive policy`).not.toMatch(/USING\s*\(\s*true\s*\)/i);
			for (const [, table] of sql.matchAll(
				/CREATE TABLE (?:IF NOT EXISTS )?"(?:public"\.")?([a-z0-9_]+)"/g
			))
				expect(sql, `${name} creates ${table} without enabling RLS`).toMatch(
					new RegExp(`ALTER TABLE "?(?:public"?\\.)?"?${table}"? ENABLE ROW LEVEL SECURITY`)
				);
		}
	});
});
