import { requireOwnCircle } from '$lib/server/care/home';
import { loadTimeline } from '$lib/server/care/timeline';
import { getDb } from '$lib/server/db';

export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	const { items, byProvider } = await loadTimeline(db, access.circleId);
	return { items, byProvider };
};
