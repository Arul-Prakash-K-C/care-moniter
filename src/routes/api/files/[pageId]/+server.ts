import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { getDb } from '$lib/server/db';
import { careDocumentPage } from '$lib/server/db/schema/care';
import { requireCircleAccess } from '$lib/server/care/access';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Member-scoped page stream. Local storage has no signed URLs, so bytes always pass through here
 * after requireCircleAccess on the page's own circle (a page of another circle is a plain 404).
 */
export const GET = async (event) => {
	// Signed-out callers learn nothing about which page ids exist.
	if (!event.locals.user) error(401, 'Please sign in to continue.');
	const pageId = event.params.pageId;
	if (!uuidPattern.test(pageId)) error(404, 'Not found');
	const [page] = await getDb()
		.select({
			circleId: careDocumentPage.circleId,
			storageKey: careDocumentPage.storageKey,
			mimeType: careDocumentPage.mimeType
		})
		.from(careDocumentPage)
		.where(eq(careDocumentPage.id, pageId))
		.limit(1);
	if (!page) error(404, 'Not found');
	await requireCircleAccess(event, page.circleId, 'record.view');
	const object = await getObjectStorageProvider().download({
		bucket: storageBucket(),
		key: page.storageKey
	});
	if (!object.ok)
		error(object.code === 'not_found' ? 404 : 502, 'This page could not be loaded right now.');
	return new Response(object.value.body as unknown as BodyInit, {
		headers: {
			'content-type': page.mimeType,
			'content-length': String(object.value.body.byteLength),
			'content-disposition': 'inline',
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "sandbox; default-src 'none'"
		}
	});
};
