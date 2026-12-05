import { getDb } from '$lib/server/db';
import { documentFilters, listDocuments, requireMyCircle } from '$lib/server/care/documents';

export const load = async (event) => {
	const access = await requireMyCircle(event, 'record.view');
	const filters = documentFilters.parse(Object.fromEntries(event.url.searchParams));
	return { filters, ...(await listDocuments(getDb(), access.circleId, filters)) };
};
