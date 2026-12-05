import { loadHome, requireOwnCircle } from '$lib/server/care/home';
import { getDb } from '$lib/server/db';

// 404 without an active membership; the layout sends such users to onboarding first.
export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	return { home: await loadHome(db, access.circleId) };
};
