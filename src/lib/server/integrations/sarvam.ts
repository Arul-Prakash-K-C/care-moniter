import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SarvamAIClient, type SarvamAI } from 'sarvamai';
import { z } from 'zod';

/**
 * Sarvam AI speech-to-text for caregiver voice notes (Tamil and English).
 *
 * Server-only. The API key is passed in by the caller (read from the server environment) and never
 * reaches the browser. Audio and transcripts are health content: never log them or put them in
 * audit metadata, and delete temporary files as soon as the job finishes.
 */

export const SARVAM_STT_MODEL = 'saaras:v4';

export type TranscriptionOptions = {
	/** BCP-47 code such as `ta-IN` or `en-IN`; `unknown` lets Sarvam detect the language. */
	languageCode?: SarvamAI.SpeechToTextLanguage;
	/** `transcribe` keeps the spoken language; `codemix` suits Tamil–English (Tanglish) speech. */
	mode?: SarvamAI.Mode;
	/** Set only when the number of speakers is known; otherwise Sarvam detects it. */
	numSpeakers?: number;
	/** Medical terms (drug names, tests) to bias recognition. saaras:v4 only; up to 50 × 64 chars. */
	keyterms?: string[];
	pollIntervalSeconds?: number;
	timeoutSeconds?: number;
};

const entrySchema = z.object({
	speaker_id: z.union([z.string(), z.number()]).transform(String),
	transcript: z.string(),
	start_time_seconds: z.number(),
	end_time_seconds: z.number()
});

export const sarvamTranscriptSchema = z.looseObject({
	request_id: z.string().nullish(),
	transcript: z.string(),
	language_code: z.string().nullish(),
	timestamps: z.unknown().optional(),
	diarized_transcript: z.object({ entries: z.array(entrySchema) }).nullish()
});

export type SarvamTranscript = z.infer<typeof sarvamTranscriptSchema>;

export type TranscriptionResult = {
	jobId: string;
	model: typeof SARVAM_STT_MODEL;
	mode: SarvamAI.Mode;
	output: SarvamTranscript;
};

export class SarvamJobError extends Error {
	constructor(
		message: string,
		readonly code:
			| 'sarvam_not_configured'
			| 'sarvam_upload_failed'
			| 'sarvam_job_failed'
			| 'sarvam_timeout'
			| 'sarvam_bad_output'
			| 'sarvam_truncated',
		readonly jobId?: string
	) {
		super(message);
		this.name = 'SarvamJobError';
	}
}

export function cleanKeyterms(terms: readonly string[] = []) {
	const unique = new Map<string, string>();
	for (const term of terms) {
		const value = term.replace(/\s+/g, ' ').trim().slice(0, 64);
		if (value) unique.set(value.toLowerCase(), value);
	}
	return [...unique.values()].slice(0, 50);
}

/**
 * Runs one Saaras v4 batch job with speaker diarization and timestamps on a local audio file:
 * create → upload → start → wait → download. Returns the validated output JSON.
 */
export async function transcribeAudioFile(
	apiKey: string | undefined,
	filePath: string,
	options: TranscriptionOptions = {}
): Promise<TranscriptionResult> {
	if (!apiKey) throw new SarvamJobError('SARVAM_API_KEY is not set.', 'sarvam_not_configured');
	const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
	const mode = options.mode ?? 'transcribe';
	const keyterms = cleanKeyterms(options.keyterms);

	const job = await client.speechToTextJob.createJob({
		model: SARVAM_STT_MODEL,
		mode,
		languageCode: options.languageCode ?? 'unknown',
		withDiarization: true,
		withTimestamps: true,
		...(options.numSpeakers ? { numSpeakers: options.numSpeakers } : {}),
		...(keyterms.length ? { keyterms } : {})
	});

	const uploaded = await job.uploadFiles([filePath]);
	if (!uploaded)
		throw new SarvamJobError('Audio upload failed.', 'sarvam_upload_failed', job.jobId);
	await job.start();

	let status: SarvamAI.JobStatusResponse;
	try {
		status = await job.waitUntilComplete(
			options.pollIntervalSeconds ?? 5,
			options.timeoutSeconds ?? 600
		);
	} catch (error) {
		throw new SarvamJobError(
			error instanceof Error ? error.message : 'Timed out waiting for the job.',
			'sarvam_timeout',
			job.jobId
		);
	}
	if (status.job_state !== 'Completed') {
		throw new SarvamJobError(
			status.error_message ?? `Job ended in state ${status.job_state}.`,
			'sarvam_job_failed',
			job.jobId
		);
	}
	const results = await job.getFileResults();
	if (results.failed.length || !results.successful.length) {
		const reason = results.failed[0]?.error_message ?? 'No successful output file.';
		throw new SarvamJobError(reason, 'sarvam_job_failed', job.jobId);
	}

	const outputDir = await mkdtemp(path.join(tmpdir(), 'sarvam-stt-'));
	try {
		await job.downloadOutputs(outputDir);
		const file = (await readdir(outputDir)).find((name) => name.endsWith('.json'));
		if (!file)
			throw new SarvamJobError('Job produced no JSON output.', 'sarvam_bad_output', job.jobId);
		const parsed = sarvamTranscriptSchema.safeParse(
			JSON.parse(await readFile(path.join(outputDir, file), 'utf8'))
		);
		if (!parsed.success) {
			throw new SarvamJobError('Unexpected transcript format.', 'sarvam_bad_output', job.jobId);
		}
		return { jobId: job.jobId, model: SARVAM_STT_MODEL, mode, output: parsed.data };
	} finally {
		await rm(outputDir, { recursive: true, force: true });
	}
}
