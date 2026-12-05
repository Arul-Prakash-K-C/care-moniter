import { error, json } from '@sveltejs/kit';
import { recordAuditEvent } from '$lib/server/audit';
import { requireRecentVerification } from '$lib/server/auth';
import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId } from '$lib/server/care/circles';
import { buildCircleExport } from '$lib/server/care/export';
import { getDb } from '$lib/server/db';
import { isAppError } from '$lib/server/errors';

/** POST: the circle as a ZIP (originals, brief PDF, facts JSON). Owner only, fresh OTP only. */
export const POST = async (event) => {
	const db = getDb();
	const access = await requireCircleAccess(event, await currentCircleId(db, event), 'data.export');
	try {
		requireRecentVerification(event);
		const result = await buildCircleExport(db, access.circleId);
		await recordAuditEvent(db, {
			action: 'circle.exported',
			actorId: access.userId,
			circleId: access.circleId,
			resourceType: 'care_circle',
			resourceId: access.circleId,
			requestId: event.locals.requestId,
			metadata: { pages: result.pageCount, missing: result.missing }
		});
		const day = new Date().toISOString().slice(0, 10);
		return new Response(result.zip as BodyInit, {
			headers: {
				'content-type': 'application/zip',
				'content-disposition': `attachment; filename="carethread-export-${day}.zip"`,
				'cache-control': 'no-store'
			}
		});
	} catch (err) {
		if (isAppError(err))
			return json(
				{ message: err.safeMessage, reverify: err.details?.reason === 'reverify' },
				{ status: err.status }
			);
		throw error(500, 'The export could not be prepared. Please try again.');
	}
};
