import { and, eq, isNotNull } from 'drizzle-orm';
import { recordAuditEvent } from '$lib/server/audit';
import type { Database } from '$lib/server/db';
import { careCircle, careDocumentPage, careVoiceNote } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';

/**
 * Deletes a circle: every row (each care table cascades from care_circle) and every stored
 * object. Only content-free audit rows remain (their circle_id becomes null). Rows go first in
 * one statement; objects are retired after, so a database failure never leaves records pointing
 * at deleted files. Callers must have checked `data.delete` and recent verification.
 */
export async function deleteCircle(
	db: Database,
	input: { circleId: string; actorId: string; requestId?: string }
) {
	const [circle] = await db
		.select({ id: careCircle.id })
		.from(careCircle)
		.where(eq(careCircle.id, input.circleId));
	if (!circle) throw new AppError('NOT_FOUND', 'Circle not found.');

	const pageKeys = await db
		.select({ key: careDocumentPage.storageKey })
		.from(careDocumentPage)
		.where(eq(careDocumentPage.circleId, input.circleId));
	const voiceKeys = await db
		.select({ key: careVoiceNote.storageKey })
		.from(careVoiceNote)
		.where(and(eq(careVoiceNote.circleId, input.circleId), isNotNull(careVoiceNote.storageKey)));
	const keys = [...pageKeys, ...voiceKeys].map((row) => row.key).filter((key) => key !== null);

	// Recorded before the delete so it is linked, then kept with circle_id set to null.
	await recordAuditEvent(db, {
		action: 'circle.deleted',
		actorId: input.actorId,
		circleId: input.circleId,
		resourceType: 'care_circle',
		resourceId: input.circleId,
		requestId: input.requestId,
		metadata: { objects: keys.length }
	});
	await db.delete(careCircle).where(eq(careCircle.id, input.circleId));

	const storage = getObjectStorageProvider();
	const bucket = storageBucket();
	// shortcut: retire is best effort (both adapters report success); add a sweep of the circle prefix if orphaned objects are ever found.
	for (const key of keys) await storage.retire({ bucket, key });
	return { objectsRemoved: keys.length };
}
