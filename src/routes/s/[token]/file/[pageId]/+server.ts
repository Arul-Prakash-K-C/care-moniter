import { error, type RequestEvent } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import {
	SHARE_COOKIE,
	findShareByToken,
	hasValidSession,
	logShareAccess,
	requestMeta,
	shareablePage
} from '$lib/server/care/shares';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';

/**
 * Streams one source page to a clinician. Re-checks on every request: the share is still valid,
 * the session cookie belongs to this share, the scope allows documents, and the frozen brief
 * cites this page. Anything else is a plain 404 so page ids cannot be probed.
 */
export const GET = async (event: RequestEvent) => {
	const db = getDb();
	const result = await findShareByToken(db, event.params.token ?? '');
	if (result.status === 'missing') error(404, 'Not found');
	if (result.status === 'gone') error(410, 'This link has expired');
	const share = result.share;
	if (!hasValidSession(share, event.cookies.get(SHARE_COOKIE))) error(401, 'Enter the PIN again.');
	const page = await shareablePage(db, share, event.params.pageId ?? '');
	if (!page) error(404, 'Not found');

	const object = await getObjectStorageProvider().download({
		bucket: storageBucket(),
		key: page.storageKey
	});
	if (!object.ok) error(object.code === 'not_found' ? 404 : 502, 'The page could not be opened.');
	await logShareAccess(db, share, 'source_viewed', requestMeta(event));
	return new Response(object.value.body as BodyInit, {
		headers: {
			'content-type': page.mimeType,
			'content-disposition': 'inline',
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "sandbox; default-src 'none'"
		}
	});
};
