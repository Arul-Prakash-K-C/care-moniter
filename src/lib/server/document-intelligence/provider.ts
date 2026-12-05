import type { IntegrationResult } from '$lib/server/integrations';
import type { PrivateObjectRef } from '$lib/server/integrations/storage';
import { getServerEnv } from '$lib/server/config/env';
import type { CareExtraction } from '$lib/types/care';
import { GeminiDocumentIntelligenceProvider } from './gemini';

export type DocumentIntelligenceInput = {
	object: PrivateObjectRef;
	mimeType: string;
	fileSize: number;
	documentType: string;
	/** Server-only byte access through ObjectStorageProvider; never a URL or client callback. */
	readObject: () => Promise<IntegrationResult<Uint8Array>>;
};

export type OcrOutput = {
	text: string;
	language?: string;
	pageCount?: number;
	confidence?: number;
};

export type ClassificationOutput = {
	documentType: string;
	confidence?: number;
	reason?: string;
};

export type ExtractedFieldOutput = {
	field: string;
	value: string;
	confidence?: number;
	page?: number;
	source?: string;
	provenanceNote?: string;
};

export type StructuredExtractionOutput = {
	fields: ReadonlyArray<ExtractedFieldOutput>;
};

/**
 * Internal port for OCR and extraction. Implementations receive private object
 * references and must never return provider secrets or mutate care tables.
 */
export interface DocumentIntelligenceProvider {
	readonly name: string;
	readonly modelIdentifier?: string;
	extractText(input: DocumentIntelligenceInput): Promise<IntegrationResult<OcrOutput>>;
	classifyDocument(
		input: DocumentIntelligenceInput,
		text?: string
	): Promise<IntegrationResult<ClassificationOutput>>;
	extractStructuredData(
		input: DocumentIntelligenceInput,
		text?: string
	): Promise<IntegrationResult<StructuredExtractionOutput>>;
	/** Document-level care facts (MASTER_PROMPT section 7), validated with `careExtraction`. */
	extractCareFacts(
		input: DocumentIntelligenceInput,
		text: string
	): Promise<IntegrationResult<CareExtraction>>;
}

export class UnavailableDocumentIntelligenceProvider implements DocumentIntelligenceProvider {
	readonly name = 'unavailable';
	readonly modelIdentifier: undefined = undefined;

	private unavailable(): IntegrationResult<never> {
		return { ok: false, code: 'provider_unavailable', retryable: false };
	}

	extractText() {
		return Promise.resolve(this.unavailable());
	}

	classifyDocument() {
		return Promise.resolve(this.unavailable());
	}

	extractStructuredData() {
		return Promise.resolve(this.unavailable());
	}

	extractCareFacts() {
		return Promise.resolve(this.unavailable());
	}
}

/** Provider selection is fail-closed: an unconfigured or unknown provider is unavailable. */
export function getDocumentIntelligenceProvider(): DocumentIntelligenceProvider {
	const env = getServerEnv();
	if (env.DOCUMENT_INTELLIGENCE_PROVIDER === 'gemini' && env.GEMINI_API_KEY) {
		return new GeminiDocumentIntelligenceProvider({
			apiKey: env.GEMINI_API_KEY,
			model: env.DOCUMENT_INTELLIGENCE_MODEL
		});
	}
	return new UnavailableDocumentIntelligenceProvider();
}

export function documentIntelligenceProviderName() {
	return getDocumentIntelligenceProvider().name;
}
