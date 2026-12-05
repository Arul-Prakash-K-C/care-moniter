import { error, fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getDocumentDetail, requireMyCircle } from '$lib/server/care/documents';
import { processDocument, requeueDocument, usesDemoFacts } from '$lib/server/care/processing';

export const load = async (event) => {
	const access = await requireMyCircle(event, 'record.view');
	const detail = await getDocumentDetail(getDb(), access.circleId, event.params.id);
	if (!detail) error(404, 'Not found');
	return {
		...detail,
		role: access.role,
		preExtracted:
			detail.document.source !== 'simulated_abdm' && (await usesDemoFacts(detail.document.title)),
		uploaded: event.url.searchParams.has('uploaded'),
		duplicate: event.url.searchParams.has('duplicate')
	};
};

export const actions = {
	retry: async (event) => {
		const access = await requireMyCircle(event, 'document.upload');
		const db = getDb();
		const job = await requeueDocument(db, access.circleId, event.params.id);
		// The URL id is only a selector: a document outside the caller's circle is a plain 404.
		if (!job && !(await getDocumentDetail(db, access.circleId, event.params.id)))
			error(404, 'Not found');
		if (!job) return fail(409, { message: 'This record is not waiting for another try.' });
		await processDocument(db, event.params.id);
		return { retried: true };
	}
};
