import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId, runFormAction } from '$lib/server/care/circles';
import { listMembers, memberFormActions } from '$lib/server/care/members';
import { getDb } from '$lib/server/db';

// Every member may see who is in the circle; only the owner (member.manage) changes it.
export const load = async (event) => {
	const db = getDb();
	const access = await requireCircleAccess(event, await currentCircleId(db, event), 'record.view');
	return {
		members: await listMembers(db, access.circleId),
		me: access.userId,
		canManage: access.role === 'owner'
	};
};

export const actions = {
	invite: (event) => runFormAction(() => memberFormActions.invite(event)),
	remove: (event) => runFormAction(() => memberFormActions.remove(event))
};
