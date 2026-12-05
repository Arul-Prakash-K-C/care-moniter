import { sql } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careRateLimit } from '$lib/server/db/schema/care';

/**
 * Fixed-window counter on care_rate_limit: one atomic upsert per hit, so it holds across
 * serverless instances. Keys must not contain PHI (use ids or hashes, e.g. `pin:<shareId>`).
 */
export async function hit(
	db: Database,
	key: string,
	limit: number,
	windowSeconds: number,
	now = new Date()
): Promise<{ allowed: boolean; remaining: number }> {
	const windowMs = windowSeconds * 1000;
	const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
	const [row] = await db
		.insert(careRateLimit)
		.values({ key, windowStart, count: 1 })
		.onConflictDoUpdate({
			target: [careRateLimit.key, careRateLimit.windowStart],
			set: { count: sql`${careRateLimit.count} + 1` }
		})
		.returning({ count: careRateLimit.count });
	// shortcut: old windows are never deleted; add a cleanup to the cron job if the table grows.
	return { allowed: row.count <= limit, remaining: Math.max(0, limit - row.count) };
}
