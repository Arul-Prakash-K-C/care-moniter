import type { IntegrationResult } from '$lib/server/integrations';
import type { DocumentIntelligenceInput, OcrOutput } from './provider';

/**
 * Turns each stored page or document into text for classification and fact extraction. Names
 * keep their SymphoCare origin ("comparison") so the copied logic stays recognisable.
 *
 * Order of preference per document:
 *   1. PDF text layer (deterministic, no model involved) when it is substantial enough to trust;
 *   2. OCR text already stored by the background `ocr` processing job;
 *   3. a live OCR call through the configured provider (`extractText`).
 */

export type ExtractionMethod = 'text' | 'ocr';
export type ExtractionStatus = 'success' | 'partial' | 'failed';

export type ExtractedComparisonDocument = {
	documentId: string;
	fileName: string;
	mimeType: string;
	extractedText: string;
	extractionMethod: ExtractionMethod;
	extractionStatus: ExtractionStatus;
	/** Safe, content-free reason when the status is not 'success'. */
	errorCode?: string;
};

export type TextExtractionSource = {
	documentId: string;
	fileName: string;
	mimeType: string;
	/** Text stored by the background OCR job, if it has already run for this document. */
	cachedOcrText?: string | null;
	input: DocumentIntelligenceInput;
};

export type TextExtractionDeps = {
	ocr: (input: DocumentIntelligenceInput) => Promise<IntegrationResult<OcrOutput>>;
	pdfText?: (bytes: Uint8Array) => Promise<string>;
};

/** Per-document cap on text sent to the model; longer reports are truncated and marked partial. */
export const maxExtractedCharacters = 60_000;
/** Below this many letters/digits the text is too thin to compare and the document fails. */
const minUsableCharacters = 10;
/** A PDF text layer with fewer letters/digits than this is treated as a scanned document. */
const minTextLayerCharacters = 120;

/** Letters and digits, ignoring the OCR prompt's [unreadable] placeholders. */
const meaningfulLength = (text: string) =>
	text.replace(/\[unreadable\]/gi, '').replace(/[^\p{L}\p{N}]/gu, '').length;

/**
 * Light, structure-preserving clean-up. It never rewrites values: it only normalizes line endings
 * and whitespace, drops control characters and collapses runs of blank lines.
 */
export function normalizeExtractedText(text: string) {
	return (
		text
			.replace(/\r\n?/g, '\n')
			.replace(/[^\S\n]+/g, (run) => (run.includes('\t') || run.length >= 3 ? ' | ' : ' '))
			// Stripping stray control characters from OCR/PDF output is the point of this regex.
			// eslint-disable-next-line no-control-regex
			.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
			.split('\n')
			.map((line) => line.replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim())
			.join('\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim()
	);
}

type PositionedItem = { str: string; x: number; y: number; width: number; fontSize: number };

/**
 * Rebuilds reading order from positioned PDF text items: items sharing a baseline become one line
 * (left to right), and a wide horizontal gap becomes a " | " column separator so lab tables keep
 * "parameter | value | unit | range | flag" together on one line.
 */
export function layoutPdfPage(items: ReadonlyArray<PositionedItem>) {
	const visible = items.filter((item) => item.str.trim());
	const rows: PositionedItem[][] = [];
	for (const item of [...visible].sort((a, b) => b.y - a.y || a.x - b.x)) {
		const tolerance = Math.max(2, item.fontSize * 0.4);
		const row = rows.find((candidate) => Math.abs(candidate[0].y - item.y) <= tolerance);
		if (row) row.push(item);
		else rows.push([item]);
	}
	return rows
		.map((row) => {
			const sorted = row.sort((a, b) => a.x - b.x);
			let line = '';
			let previousEnd: number | null = null;
			for (const item of sorted) {
				if (previousEnd !== null) {
					const gap = item.x - previousEnd;
					line += gap > Math.max(item.fontSize, 6) * 1.5 ? ' | ' : gap > 0.5 ? ' ' : '';
				}
				line += item.str;
				previousEnd = item.x + item.width;
			}
			return line;
		})
		.join('\n');
}

/** PDF text-layer extraction via unpdf (pdf.js built for serverless runtimes). */
export async function extractPdfTextLayer(bytes: Uint8Array) {
	const { extractTextItems } = await import('unpdf');
	// pdf.js detaches the buffer it is given; hand it a copy so the caller's bytes stay usable.
	const { items } = await extractTextItems(new Uint8Array(bytes));
	return items
		.map((page, index) => `--- Page ${index + 1} ---\n${layoutPdfPage(page)}`)
		.join('\n\n');
}

function finalize(
	source: TextExtractionSource,
	rawText: string,
	extractionMethod: ExtractionMethod,
	partialCode?: string
): ExtractedComparisonDocument {
	let extractedText = normalizeExtractedText(rawText);
	let errorCode = partialCode;
	if (meaningfulLength(extractedText) < minUsableCharacters)
		return {
			documentId: source.documentId,
			fileName: source.fileName,
			mimeType: source.mimeType,
			extractedText: '',
			extractionMethod,
			extractionStatus: 'failed',
			errorCode: 'no_readable_text'
		};
	if (extractedText.length > maxExtractedCharacters) {
		extractedText = extractedText.slice(0, maxExtractedCharacters);
		errorCode = 'text_truncated';
	}
	return {
		documentId: source.documentId,
		fileName: source.fileName,
		mimeType: source.mimeType,
		extractedText,
		extractionMethod,
		extractionStatus: errorCode ? 'partial' : 'success',
		...(errorCode ? { errorCode } : {})
	};
}

export async function extractComparisonDocumentText(
	source: TextExtractionSource,
	deps: TextExtractionDeps
): Promise<ExtractedComparisonDocument> {
	const failed = (errorCode: string): ExtractedComparisonDocument => ({
		documentId: source.documentId,
		fileName: source.fileName,
		mimeType: source.mimeType,
		extractedText: '',
		extractionMethod: 'ocr',
		extractionStatus: 'failed',
		errorCode
	});

	if (source.mimeType === 'application/pdf') {
		const bytes = await source.input.readObject();
		if (!bytes.ok) return failed(bytes.code);
		try {
			const layer = await (deps.pdfText ?? extractPdfTextLayer)(bytes.value);
			// Only trust a text layer that carries real content; scanned PDFs often have an empty or
			// near-empty one (page numbers, a scanner watermark).
			if (meaningfulLength(layer.replace(/--- Page \d+ ---/g, '')) >= minTextLayerCharacters)
				return finalize(source, layer, 'text');
		} catch {
			// Unreadable/encrypted text layer: fall through to OCR.
		}
	}

	if (source.cachedOcrText && meaningfulLength(source.cachedOcrText) >= minUsableCharacters)
		return finalize(source, source.cachedOcrText, 'ocr');

	let result: IntegrationResult<OcrOutput>;
	try {
		result = await deps.ocr(source.input);
	} catch {
		return failed('ocr_failed');
	}
	if (!result.ok) return failed(result.code);
	return finalize(source, result.value.text, 'ocr');
}
