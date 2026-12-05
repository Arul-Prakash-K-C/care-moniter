import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '$lib/server/db';
import { careDocument, careDocumentPage, careNoteBack } from '$lib/server/db/schema/care';
import { validateUpload } from '$lib/server/files/validation';
import {
	careStorageKey,
	getObjectStorageProvider,
	storageBucket
} from '$lib/server/integrations/storage';
import { AppError } from '$lib/server/errors';
import { sendAlert } from './alerts';
import { hit } from './rate-limit';
import { logShareAccess, shareAlertParts, type RequestMeta, type Share } from './shares';

const NOTE_LIMIT = 5;
const NOTE_WINDOW_SECONDS = 60 * 60;

export const noteBackInput = z.object({
	text: z
		.string()
		.trim()
		.min(1, 'Write a note before sending.')
		.max(1000, 'Keep the note under 1000 characters.'),
	authorLabel: z.string().trim().max(60, 'Keep your role under 60 characters.')
});
export type NoteBackInput = z.infer<typeof noteBackInput>;

/**
 * A clinician's note back to the circle (MASTER_PROMPT section 9): stored as a
 * `clinician_note_back` document with status `needs_review`, with the optional file as page 1.
 * The caller must already have checked the share and its session.
 */
export async function addNoteBack(
	db: Database,
	share: Share,
	input: NoteBackInput,
	file: File | null,
	meta: RequestMeta,
	now = new Date()
) {
	const { allowed } = await hit(db, `note:${share.id}`, NOTE_LIMIT, NOTE_WINDOW_SECONDS, now);
	if (!allowed)
		throw new AppError('USAGE_LIMIT', 'Too many notes on this share.', {
			safeMessage: 'Too many notes were sent from this link. Please try again later.'
		});
	const upload = file && file.size > 0 ? await validateUpload(file) : null;

	const [document] = await db
		.insert(careDocument)
		.values({
			circleId: share.circleId,
			title: 'Note from clinician',
			documentType: 'other',
			source: 'clinician_note_back',
			pageCount: upload ? 1 : 0,
			status: 'needs_review'
		})
		.returning({ id: careDocument.id });

	if (file && upload) {
		const body = new Uint8Array(await file.arrayBuffer());
		const key = careStorageKey(share.circleId, document.id, 1, upload.extension);
		const stored = await getObjectStorageProvider().upload({ bucket: storageBucket(), key }, body, {
			contentType: upload.mimeType,
			byteSize: body.byteLength
		});
		if (!stored.ok) {
			await db.delete(careDocument).where(eq(careDocument.id, document.id));
			throw new AppError('INTEGRATION_FAILURE', 'Note file upload failed.', {
				safeMessage: 'The file could not be saved. Send the note again, or without the file.'
			});
		}
		await db.insert(careDocumentPage).values({
			circleId: share.circleId,
			documentId: document.id,
			pageNo: 1,
			storageKey: key,
			mimeType: upload.mimeType,
			byteSize: body.byteLength,
			sha256: createHash('sha256').update(body).digest('hex')
		});
	}

	const [note] = await db
		.insert(careNoteBack)
		.values({
			circleId: share.circleId,
			shareId: share.id,
			text: input.text,
			documentId: document.id,
			authorLabel: input.authorLabel || null
		})
		.returning({ id: careNoteBack.id });
	await logShareAccess(db, share, 'note_added', meta);
	const { who, time, label } = await shareAlertParts(db, share, now);
	await sendAlert(
		db,
		share.circleId,
		'share_note_back',
		`A clinician left a note on ${who} CareThread brief at ${time}${label}.`
	);
	return { noteId: note.id, documentId: document.id };
}
