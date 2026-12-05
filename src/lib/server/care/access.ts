import { error, type RequestEvent } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import { getDb, type Database } from '$lib/server/db';
import { careCircleMember, type MemberRole } from '$lib/server/db/schema/care';
import { can, type Capability, type CapabilityContext } from './capabilities';

export type CircleAccess = { userId: string; circleId: string; role: MemberRole };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only way into circle data: session → active membership (re-read from the database on
 * every call) → role → capability. 401 signed out, 404 not an active member (never reveals that
 * the circle exists), 403 role lacks the capability. `circleId` is a selector, not authorisation.
 */
export async function requireCircleAccess(
	event: Pick<RequestEvent, 'locals'>,
	circleId: string,
	capability: Capability,
	ctx?: CapabilityContext
): Promise<CircleAccess> {
	const userId = event.locals.user?.id;
	if (!userId) throw error(401, 'Please sign in to continue.');
	if (!uuidPattern.test(circleId)) throw error(404, 'Not found');
	const [member] = await getDb()
		.select({ role: careCircleMember.role })
		.from(careCircleMember)
		.where(
			and(
				eq(careCircleMember.circleId, circleId),
				eq(careCircleMember.userId, userId),
				eq(careCircleMember.status, 'active')
			)
		)
		.limit(1);
	if (!member) throw error(404, 'Not found');
	if (!can(member.role, capability, ctx))
		throw error(403, 'You do not have permission to do this.');
	return { userId, circleId, role: member.role };
}

/** The caller's circle for the app shell. */
export async function getActiveMembership(db: Database, userId: string) {
	// shortcut: one circle per user in the MVP, so the oldest active membership wins; add a circle switcher when users can belong to several.
	const [member] = await db
		.select({ circleId: careCircleMember.circleId, role: careCircleMember.role })
		.from(careCircleMember)
		.where(and(eq(careCircleMember.userId, userId), eq(careCircleMember.status, 'active')))
		.orderBy(asc(careCircleMember.createdAt))
		.limit(1);
	return member ?? null;
}
