import { error, type RequestEvent } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getActiveMembership, requireCircleAccess } from '$lib/server/care/access';
import type { Capability } from '$lib/server/care/capabilities';

/**
 * The signed-in user's own circle, checked with requireCircleAccess. The circle comes from the
 * session, never from the URL: 401 signed out, 404 no active membership, 403 missing capability.
 */
export async function requireOwnCircle(
	event: Pick<RequestEvent, 'locals'>,
	capability: Capability
) {
	const userId = event.locals.user?.id;
	if (!userId) throw error(401, 'Please sign in to continue.');
	const membership = await getActiveMembership(getDb(), userId, event.locals.selectedCircle);
	if (!membership) throw error(404, 'Not found');
	return requireCircleAccess(event, membership.circleId, capability);
}
