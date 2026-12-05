import { requireOwnCircle } from '$lib/server/care/home';
import { loadLabs } from '$lib/server/care/labs';
import { getDb } from '$lib/server/db';

export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	return { tests: await loadLabs(db, access.circleId) };
};
