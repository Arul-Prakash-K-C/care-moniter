import { error, type RequestEvent } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import { getDb, type Database } from '$lib/server/db';
import { careCircleMember, carePatient, type MemberRole } from '$lib/server/db/schema/care';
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

/** The selected circle (a selector only; getActiveMembership re-checks membership every time). */
export const CIRCLE_COOKIE = 'circle';
export const circleCookieOptions = (secure: boolean) =>
	({
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: 60 * 60 * 24 * 365
	}) as const;

/**
 * The caller's current circle: `selected` (the `circle` cookie, via locals.selectedCircle) when
 * the user is an active member of it, otherwise the oldest active membership. A forged or stale
 * cookie therefore falls back safely; callers still pass the result to requireCircleAccess.
 */
export async function getActiveMembership(db: Database, userId: string, selected?: string | null) {
	const active = and(eq(careCircleMember.userId, userId), eq(careCircleMember.status, 'active'));
	const columns = { circleId: careCircleMember.circleId, role: careCircleMember.role };
	if (selected && uuidPattern.test(selected)) {
		const [chosen] = await db
			.select(columns)
			.from(careCircleMember)
			.where(and(active, eq(careCircleMember.circleId, selected)))
			.limit(1);
		if (chosen) return chosen;
	}
	const [member] = await db
		.select(columns)
		.from(careCircleMember)
		.where(active)
		.orderBy(asc(careCircleMember.createdAt))
		.limit(1);
	return member ?? null;
}

/** Every circle the user is an active member of, by patient name, for the patient switcher. */
export async function listMemberships(db: Database, userId: string) {
	return db
		.select({
			circleId: careCircleMember.circleId,
			role: careCircleMember.role,
			patientName: carePatient.displayName
		})
		.from(careCircleMember)
		.leftJoin(carePatient, eq(carePatient.circleId, careCircleMember.circleId))
		.where(and(eq(careCircleMember.userId, userId), eq(careCircleMember.status, 'active')))
		.orderBy(asc(careCircleMember.createdAt));
}
