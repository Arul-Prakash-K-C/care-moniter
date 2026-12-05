/**
 * True when a Postgres unique constraint rejected the write. Drizzle wraps driver errors (the
 * Postgres code sits on `cause`), so the whole cause chain is checked.
 */
export function isUniqueViolation(value: unknown): boolean {
	for (let current = value, depth = 0; current && depth < 5; depth++) {
		if (typeof current !== 'object') return false;
		if ('code' in current && current.code === '23505') return true;
		current = 'cause' in current ? current.cause : null;
	}
	return false;
}
