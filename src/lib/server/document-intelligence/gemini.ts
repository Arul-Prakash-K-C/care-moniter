import type { IntegrationResult } from '$lib/server/integrations';
import { allowedUploadTypes } from '$lib/server/files/validation';
import { toIsoDate } from '$lib/server/care/normalise';
import {
	careDocumentType,
	careExtraction,
	extractedFact,
	factKind,
	factKinds,
	factValueSchemas,
	providerKind,
	providerKinds,
	type CareExtraction
} from '$lib/types/care';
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

	/**
	 * Document-level care facts (MASTER_PROMPT section 7 step 5). Sends the page text when there is
	 * any (no image needed), otherwise the stored page itself. Every fact is validated against the
	 * shared zod schema; facts that fail are dropped rather than repaired.
	 */
	async extractCareFacts(
		input: DocumentIntelligenceInput,
		text: string
	): Promise<IntegrationResult<CareExtraction>> {
		const prompt = `${safetyInstruction} ${careFactsPrompt}`;
		const result = text.trim()
			? await this.sendWithRetries(
					this.modelIdentifier,
					`${prompt}\n\nDocument text (pages are marked "--- Page N ---"):\n${text}`,
					[],
					careFactsResponseSchema,
					60_000
				)
			: await this.generate(input, prompt, careFactsResponseSchema);
		if (!result.ok) return result;
		const extraction = toCareExtraction(parseJson(result.value));
		return extraction
			? { ok: true, value: extraction }
			: failure('invalid_structured_output', false);
	}
}

const careFactsPrompt = `Extract the care facts written in this medical document, for a family's own record.
Rules: extract only what is written. Never infer, never diagnose, never add normal ranges or flags that are not printed. Copy names, values, units and ranges exactly as printed.
Every fact carries "page" (1-based), "sourceQuote" (the verbatim text it came from, at most 200 characters) and "confidence" from 0 to 1.
If a line that looks clinically relevant cannot be read, return a fact with kind "unreadable" and its page instead of guessing.
Fact kinds and their value fields:
- medication: name_as_written, strength, form, dose, frequency, duration, route, instructions
- lab_result: test_as_written, value, unit, reference_range_as_printed, flag_as_printed, sample_date
- condition: text_as_written
- allergy: substance_as_written, reaction_as_written
- admission: admit_date, discharge_date, reason_as_written
- procedure: text_as_written, date
- advice: text
- follow_up: text, date
Write dates as YYYY-MM-DD when the full date is printed, otherwise null. Also return the document type, the document date, the provider (hospital, clinic, lab or pharmacy) name and kind as printed, and the language code of the text (for example en or ta).`;

const careValueFields = {
	name_as_written: 'STRING',
	strength: 'STRING',
	form: 'STRING',
	dose: 'STRING',
	frequency: 'STRING',
	duration: 'STRING',
	route: 'STRING',
	instructions: 'STRING',
	test_as_written: 'STRING',
	value: 'STRING',
	unit: 'STRING',
	reference_range_as_printed: 'STRING',
	flag_as_printed: 'STRING',
	sample_date: 'STRING',
	text_as_written: 'STRING',
	substance_as_written: 'STRING',
	reaction_as_written: 'STRING',
	admit_date: 'STRING',
	discharge_date: 'STRING',
	reason_as_written: 'STRING',
	date: 'STRING',
	text: 'STRING'
} as const;

const careFactsResponseSchema = {
	type: 'OBJECT',
	properties: {
		documentType: { type: 'STRING', enum: allowedDocumentTypes },
		documentDate: { type: 'STRING', nullable: true },
		providerName: { type: 'STRING', nullable: true },
		providerKind: { type: 'STRING', enum: [...providerKinds], nullable: true },
		language: { type: 'STRING', nullable: true },
		facts: {
			type: 'ARRAY',
			items: {
				type: 'OBJECT',
				properties: {
					kind: { type: 'STRING', enum: [...factKinds] },
					page: { type: 'INTEGER' },
					sourceQuote: { type: 'STRING' },
					confidence: { type: 'NUMBER' },
					value: {
						type: 'OBJECT',
						properties: Object.fromEntries(
							Object.entries(careValueFields).map(([key, type]) => [key, { type, nullable: true }])
						)
					}
				},
				required: ['kind', 'page', 'sourceQuote', 'confidence']
			}
		}
	},
	required: ['documentType', 'facts']
};

const dateFields = new Set(['sample_date', 'admit_date', 'discharge_date', 'date']);

/** Raw model output → CareExtraction: keeps each kind's own fields, ISO dates, valid facts only. */
export function toCareExtraction(raw: unknown): CareExtraction | undefined {
	const document = z
		.object({
			documentType: z.string(),
			documentDate: z.string().nullish(),
			providerName: z.string().nullish(),
			providerKind: z.string().nullish(),
			language: z.string().nullish(),
			facts: z.array(z.record(z.string(), z.unknown())).max(500)
		})
		.safeParse(raw);
	if (!document.success) return undefined;
	const facts = document.data.facts.flatMap((item) => {
		const kind = factKind.safeParse(item.kind);
		if (!kind.success) return [];
		const rawValue = (item.value ?? {}) as Record<string, unknown>;
		const shape = factValueSchemas[kind.data];
		const value =
			kind.data === 'unreadable'
				? { unreadable: true }
				: Object.fromEntries(
						Object.keys(shape.shape)
							.filter((key) => rawValue[key] !== null && rawValue[key] !== undefined)
							.map((key) => [
								key,
								dateFields.has(key) ? toIsoDate(String(rawValue[key])) : rawValue[key]
							])
					);
		const fact = extractedFact.safeParse({
			kind: kind.data,
			value,
			page: item.page,
			sourceQuote: typeof item.sourceQuote === 'string' ? item.sourceQuote.slice(0, 200) : '',
			confidence: item.confidence
		});
		return fact.success ? [fact.data] : [];
	});
	const parsed = careExtraction.safeParse({
		documentType: careDocumentType.safeParse(document.data.documentType).data ?? 'other',
		documentDate: toIsoDate(document.data.documentDate),
		providerName: document.data.providerName?.slice(0, 200) || null,
		providerKind: providerKind.safeParse(document.data.providerKind).data ?? null,
		language: document.data.language?.slice(0, 16) || null,
		facts
	});
	return parsed.success ? parsed.data : undefined;
}
