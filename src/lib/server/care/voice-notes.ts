import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { recordAuditEvent } from '$lib/server/audit';
import { getServerEnv } from '$lib/server/config/env';
import type { Database } from '$lib/server/db';
import { careVoiceNote } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { SarvamJobError, transcribeAudioFile } from '$lib/server/integrations/sarvam';

/** About 15 minutes at the 32 kbps the recorder uses; the page stops recording at 3 minutes. */
export const MAX_AUDIO_BYTES = 4_200_000;
export const MAX_TRANSCRIPT_CHARS = 2000;

const AUDIO_EXTENSIONS: Record<string, string> = {
	'audio/webm': '.webm',
	'audio/ogg': '.ogg',
	'audio/mp4': '.m4a',
	'audio/x-m4a': '.m4a',
	'audio/aac': '.aac',
	'audio/mpeg': '.mp3',
	'audio/wav': '.wav',
	'audio/x-wav': '.wav'
};

const LANGUAGE_CODES = { ta: 'ta-IN', en: 'en-IN', auto: 'unknown' } as const;
export const transcribeLanguage = z.enum(['ta', 'en', 'auto']).catch('auto');

export function isTranscriptionConfigured() {
	return Boolean(getServerEnv().SARVAM_API_KEY);
}

/**
 * Sends one recording to Sarvam and returns the transcript text. The audio is written to a
 * temporary file only for the upload and deleted straight after; it is never stored.
 * Audio and transcripts are health content: never log them.
 */
export async function transcribeVoiceNote(
	audio: File,
	language: z.infer<typeof transcribeLanguage>
) {
	const mimeType = audio.type.split(';')[0].trim().toLowerCase();
	const extension = AUDIO_EXTENSIONS[mimeType];
	if (!extension) throw new AppError('VALIDATION_ERROR', 'This audio format is not supported.');
	if (audio.size === 0) throw new AppError('VALIDATION_ERROR', 'The recording is empty.');
	if (audio.size > MAX_AUDIO_BYTES)
		throw new AppError('VALIDATION_ERROR', 'The recording is too long. Keep it under 3 minutes.');

	const work = await mkdtemp(path.join(tmpdir(), 'voice-note-'));
	try {
		const file = path.join(work, `note${extension}`);
		await writeFile(file, Buffer.from(await audio.arrayBuffer()));
		const result = await transcribeAudioFile(getServerEnv().SARVAM_API_KEY, file, {
			languageCode: LANGUAGE_CODES[language],
			mode: 'transcribe',
			numSpeakers: 1,
			timeoutSeconds: 120
		});
		return result.output.transcript.trim().slice(0, MAX_TRANSCRIPT_CHARS);
	} catch (cause) {
		if (cause instanceof AppError) throw cause;
		if (cause instanceof SarvamJobError && cause.code === 'sarvam_not_configured')
			throw new AppError('INTEGRATION_FAILURE', 'Sarvam is not configured.', {
				status: 503,
				safeMessage: 'Voice transcription is not set up. Type the note instead.'
			});
		throw new AppError('INTEGRATION_FAILURE', `Transcription failed: ${(cause as Error)?.name}`, {
			status: 502,
			safeMessage:
				cause instanceof SarvamJobError && cause.code === 'sarvam_timeout'
					? 'Transcription is taking too long. Please try again, or type the note.'
					: 'The recording could not be transcribed. Please try again, or type the note.'
		});
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

/** `YYYY-MM-DDTHH:MM` from a datetime-local input, read as India time. */
// shortcut: assumes the caregiver is in India (IST, +05:30); send the browser's offset when the app serves other time zones.
export function parseIstLocal(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
	const date = new Date(`${value}:00+05:30`);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** A Date as the `YYYY-MM-DDTHH:MM` value of a datetime-local input in India time. */
export function toIstLocal(date: Date) {
	return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 16);
}

export function voiceNoteInput(now = new Date()) {
	return z
		.object({
			transcript: z
				.string()
				.trim()
				.max(MAX_TRANSCRIPT_CHARS, `Keep the note under ${MAX_TRANSCRIPT_CHARS} characters.`),
			language: z.enum(['en', 'ta']).catch('en'),
			lastSeenNormal: z
				.string()
				.trim()
				.transform((value, ctx) => {
					if (!value) return null;
					const date = parseIstLocal(value);
					if (!date) {
						ctx.addIssue({ code: 'custom', message: 'Enter a valid date and time.' });
						return z.NEVER;
					}
					if (date.getTime() > now.getTime() + 5 * 60_000) {
						ctx.addIssue({ code: 'custom', message: 'Last seen normal cannot be in the future.' });
						return z.NEVER;
					}
					return date;
				})
		})
		.refine((value) => value.transcript || value.lastSeenNormal, {
			message: 'Write or record a note, or enter when they were last seen normal.'
		});
}

/** Saves tonight's note as a new row (older notes stay as history). Only the transcript is kept. */
export async function saveVoiceNote(
	db: Database,
	actor: { circleId: string; userId: string; requestId?: string },
	input: { transcript: string; language: 'en' | 'ta'; lastSeenNormal: Date | null }
) {
	// shortcut: the audio itself is not stored (storage_key stays null), only the edited transcript; keep audio if clinicians ask to hear it.
	const [row] = await db
		.insert(careVoiceNote)
		.values({
			circleId: actor.circleId,
			language: input.language,
			transcript: input.transcript || null,
			lastSeenNormalAt: input.lastSeenNormal,
			recordedBy: actor.userId
		})
		.returning({ id: careVoiceNote.id });
	await recordAuditEvent(db, {
		action: 'voice_note.saved',
		actorId: actor.userId,
		circleId: actor.circleId,
		resourceType: 'voice_note',
		resourceId: row.id,
		requestId: actor.requestId,
		metadata: { chars: input.transcript.length, hasLastSeenNormal: Boolean(input.lastSeenNormal) }
	});
	return row;
}

export async function latestVoiceNote(db: Database, circleId: string) {
	const [row] = await db
		.select()
		.from(careVoiceNote)
		.where(eq(careVoiceNote.circleId, circleId))
		.orderBy(desc(careVoiceNote.createdAt), desc(careVoiceNote.id))
		.limit(1);
	return row ?? null;
}
