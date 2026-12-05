import { error, json } from '@sveltejs/kit';
import { requireOwnCircle } from '$lib/server/care/brief/circle';
import { hasGrantedConsent } from '$lib/server/care/consent';
import { hit } from '$lib/server/care/rate-limit';
import { transcribeLanguage, transcribeVoiceNote } from '$lib/server/care/voice-notes';
import { getDb } from '$lib/server/db';
import { AppError } from '$lib/server/errors';
import type { RequestHandler } from './$types';

/** POST multipart `audio` (+ `language`): returns `{ transcript }` for the caregiver to edit. */
export const POST: RequestHandler = async (event) => {
	const { userId, circleId } = await requireOwnCircle(event, 'brief.create');
	if (!(await hasGrantedConsent(getDb(), circleId)))
		throw error(409, 'Consent is needed before adding records. Record it on the Consent page.');
	const { allowed } = await hit(getDb(), `stt:${userId}`, 10, 10 * 60);
	if (!allowed) throw error(429, 'Too many recordings. Wait a few minutes, or type the note.');

	const form = await event.request.formData().catch(() => null);
	const audio = form?.get('audio');
	if (!(audio instanceof File)) throw error(400, 'Attach a recording.');
	try {
		const transcript = await transcribeVoiceNote(
			audio,
			transcribeLanguage.parse(form?.get('language'))
		);
		return json({ transcript });
	} catch (cause) {
		if (cause instanceof AppError) throw error(cause.status, cause.safeMessage);
		throw cause;
	}
};
