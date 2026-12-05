import type { IntegrationResult } from '$lib/server/integrations';
import { allowedUploadTypes } from '$lib/server/files/validation';
import { careDocumentType, type CareExtraction } from '$lib/types/care';
import type {
	ClassificationOutput,
	DocumentIntelligenceInput,
	DocumentIntelligenceProvider,
	ExtractedFieldOutput,
	OcrOutput,
	StructuredExtractionOutput
} from './provider';
import { z } from 'zod';

const DEFAULT_MODEL = 'gemini-flash-latest';
const maxAttempts = 3;
const retryDelayMs = 1_500;
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const allowedDocumentTypes = careDocumentType.options;
const maxInlineBytes = 20 * 1024 * 1024;

type GeminiPart = { text?: string };
type GeminiResponse = { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> };
type FetchLike = typeof fetch;

const classificationResponseSchema = z.object({
	documentType: careDocumentType,
	confidence: z.number().min(0).max(1).nullable().optional(),
	reason: z.string().max(500).nullable().optional()
});

const fieldResponseSchema = z.object({
	fields: z.array(
		z.object({
			field: z.string().min(1).max(160),
			value: z.string().max(4000),
			confidence: z.number().min(0).max(1).nullable().optional(),
			page: z.number().int().positive().nullable().optional(),
			source: z.string().max(80).nullable().optional(),
			provenanceNote: z.string().max(500).nullable().optional()
		})
	)
});

const structuredFields: Record<string, readonly string[]> = {
	lab_report: ['test_name', 'result', 'unit', 'reference_range', 'abnormal_indicator'],
	prescription: ['medicine_name', 'dosage', 'frequency', 'duration', 'route'],
	referral: ['referring_provider', 'specialty', 'reason', 'date'],
	imaging_report: ['modality', 'body_region', 'impression']
};

function failure(code: string, retryable: boolean): IntegrationResult<never> {
	return { ok: false, code, retryable };
}

function responseText(response: unknown) {
	const parsed = response as GeminiResponse;
	return (
		parsed.candidates?.[0]?.content?.parts
			?.map((part) => part.text ?? '')
			.join('')
			?.trim() ?? ''
	);
}

function parseJson(text: string) {
	const normalized = text
		.replace(/^```(?:json)?\s*/i, '')
		.replace(/\s*```$/i, '')
		.trim();
	try {
		return JSON.parse(normalized) as unknown;
	} catch {
		return undefined;
	}
}

function extractionPrompt(documentType: string) {
	const fields = structuredFields[documentType];
	if (!fields) return undefined;
	return `Extract only the following fields from this ${documentType} document: ${fields.join(', ')}.
Return only information explicitly present in the document. Do not infer missing clinical information. Do not diagnose, recommend treatment, or invent values. Return an empty fields array when a value is unavailable. Preserve units and reference ranges. Include page and source information when possible. Each field value must be plain text.`;
}

/**
 * OCR transcription prompt. The output feeds fact extraction, so table rows are written out
 * as one labelled line per value instead of columns that lose their alignment in plain text.
 */
const ocrPrompt = `Transcribe all text in this medical document faithfully, as plain text. Do not summarize, interpret, correct, or add anything; do not diagnose or recommend treatment. Transcribe numbers, units, dates, and names exactly as printed; write [unreadable] for text you cannot read instead of guessing.
Keep the document's structure: report titles, section headings, patient/report header fields (e.g. "Report Date: ..."), and paragraph order.
For each row of a results table, write the test name followed by its result on one line, then the reference range and any printed flag, e.g.:
Fasting Blood Sugar: 126 mg/dL
Reference Range: 70-100 mg/dL
Flag: H
Keep narrative sections (Findings, Impression, Remarks, Microscopy, etc.) as written.`;

const safetyInstruction =
	'Extract only information present in the document. Do not infer missing clinical information. Do not diagnose. Do not recommend treatment. Do not invent values. Return null when information is unavailable.';

export class GeminiDocumentIntelligenceProvider implements DocumentIntelligenceProvider {
	readonly name = 'gemini';
	readonly modelIdentifier: string;

	private readonly apiKey: string;
	private readonly fetchImpl: FetchLike;
	private readonly maxFileSizeBytes: number;

	constructor(options: {
		apiKey: string;
		model?: string;
		fetchImpl?: FetchLike;
		maxFileSizeBytes?: number;
	}) {
		this.apiKey = options.apiKey;
		this.modelIdentifier = options.model || DEFAULT_MODEL;
		this.fetchImpl = options.fetchImpl ?? fetch;
		this.maxFileSizeBytes = options.maxFileSizeBytes ?? 10 * 1024 * 1024;
	}

	private validateInput(input: DocumentIntelligenceInput) {
		if (!(input.mimeType in allowedUploadTypes)) return failure('unsupported_file_type', false);
		if (
			!Number.isFinite(input.fileSize) ||
			input.fileSize <= 0 ||
			input.fileSize > this.maxFileSizeBytes
		)
			return failure('document_too_large', false);
		return undefined;
	}

	/** Sends one prompt with one private document inline (OCR, classification, extraction). */
	private async generate(
		input: DocumentIntelligenceInput,
		prompt: string,
		responseSchema?: Record<string, unknown>
	): Promise<IntegrationResult<string>> {
		const invalid = this.validateInput(input);
		if (invalid) return invalid;
		const object = await input.readObject();
		if (!object.ok) return object;
		if (object.value.byteLength > maxInlineBytes) return failure('document_too_large', false);
		const documentPart = {
			inlineData: { mimeType: input.mimeType, data: Buffer.from(object.value).toString('base64') }
		};
		return this.sendWithRetries(
			this.modelIdentifier,
			prompt,
			[documentPart],
			responseSchema,
			30_000
		);
	}

	/** Gemini intermittently answers 429/503 under load; retry those with a short backoff. */
	private async sendWithRetries(
		model: string,
		prompt: string,
		documentParts: Array<Record<string, unknown>>,
		responseSchema: Record<string, unknown> | undefined,
		timeoutMs: number
	): Promise<IntegrationResult<string>> {
		let result = await this.sendRequest(model, prompt, documentParts, responseSchema, timeoutMs);
		for (let attempt = 1; attempt < maxAttempts && !result.ok; attempt++) {
			if (result.code !== 'provider_unavailable' && result.code !== 'provider_rate_limited') break;
			await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
			result = await this.sendRequest(model, prompt, documentParts, responseSchema, timeoutMs);
		}
		return result;
	}

	private async sendRequest(
		model: string,
		prompt: string,
		documentParts: Array<Record<string, unknown>>,
		responseSchema: Record<string, unknown> | undefined,
		timeoutMs: number
	): Promise<IntegrationResult<string>> {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), timeoutMs);
		try {
			const response = await this.fetchImpl(
				`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
					body: JSON.stringify({
						contents: [{ parts: [{ text: prompt }, ...documentParts] }],
						generationConfig: responseSchema
							? { responseMimeType: 'application/json', responseSchema }
							: undefined
					}),
					signal: controller.signal
				}
			);
			if (response.status === 401 || response.status === 403)
				return failure('provider_authentication_failed', false);
			if (response.status === 408 || response.status === 429 || response.status >= 500)
				return failure(
					response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable',
					true
				);
			if (!response.ok) return failure('provider_request_failed', false);
			let payload: unknown;
			try {
				payload = await response.json();
			} catch {
				return failure('provider_malformed_response', false);
			}
			const text = responseText(payload);
			return text ? { ok: true, value: text } : failure('provider_malformed_response', false);
		} catch (error) {
			return failure(
				error instanceof Error && error.name === 'AbortError'
					? 'provider_timeout'
					: 'provider_unavailable',
				true
			);
		} finally {
			clearTimeout(timeout);
		}
	}

	async extractText(input: DocumentIntelligenceInput): Promise<IntegrationResult<OcrOutput>> {
		const result = await this.generate(input, ocrPrompt);
		return result.ok ? { ok: true, value: { text: result.value } } : result;
	}

	async classifyDocument(
		input: DocumentIntelligenceInput
	): Promise<IntegrationResult<ClassificationOutput>> {
		const result = await this.generate(
			input,
			`${safetyInstruction} Classify this document using exactly one of these allowed document types: ${allowedDocumentTypes.join(', ')}. Return a short safe reason based only on visible document characteristics.`,
			{
				type: 'OBJECT',
				properties: {
					documentType: { type: 'STRING', enum: allowedDocumentTypes },
					confidence: { type: 'NUMBER', nullable: true },
					reason: { type: 'STRING', nullable: true }
				},
				required: ['documentType']
			}
		);
		if (!result.ok) return result;
		const parsed = classificationResponseSchema.safeParse(parseJson(result.value));
		if (!parsed.success) return failure('invalid_structured_output', false);
		return {
			ok: true,
			value: {
				documentType: parsed.data.documentType,
				confidence: parsed.data.confidence ?? undefined,
				reason: parsed.data.reason ?? undefined
			}
		};
	}

	async extractStructuredData(
		input: DocumentIntelligenceInput
	): Promise<IntegrationResult<StructuredExtractionOutput>> {
		const prompt = extractionPrompt(input.documentType);
		if (!prompt) return failure('unsupported_document_type', false);
		const result = await this.generate(input, `${safetyInstruction} ${prompt}`, {
			type: 'OBJECT',
			properties: {
				fields: {
					type: 'ARRAY',
					items: {
						type: 'OBJECT',
						properties: {
							field: { type: 'STRING' },
							value: { type: 'STRING' },
							confidence: { type: 'NUMBER', nullable: true },
							page: { type: 'INTEGER', nullable: true },
							source: { type: 'STRING', nullable: true },
							provenanceNote: { type: 'STRING', nullable: true }
						},
						required: ['field', 'value']
					}
				}
			},
			required: ['fields']
		});
		if (!result.ok) return result;
		const parsed = fieldResponseSchema.safeParse(parseJson(result.value));
		if (!parsed.success) return failure('invalid_structured_output', false);
		const allowed = new Set(structuredFields[input.documentType]);
		const fields: ExtractedFieldOutput[] = parsed.data.fields
			.filter((field) => allowed.has(field.field) && field.value.trim().length > 0)
			.map((field) => ({
				field: field.field,
				value: field.value,
				confidence: field.confidence ?? undefined,
				page: field.page ?? undefined,
				source: field.source ?? 'document',
				provenanceNote: field.provenanceNote ?? undefined
			}));
		return { ok: true, value: { fields } };
	}

	// The pipeline agent implements this (MASTER_PROMPT section 7); until then it reports not implemented.
	async extractCareFacts(): Promise<IntegrationResult<CareExtraction>> {
		return failure('not_implemented', false);
	}
}
