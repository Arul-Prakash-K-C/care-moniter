import { AppError } from '$lib/server/errors';
export { careDocumentType } from '$lib/types/care';

export const allowedUploadTypes = {
	'application/pdf': ['pdf'],
	'image/jpeg': ['jpg', 'jpeg'],
	'image/png': ['png'],
	'image/webp': ['webp']
} as const;

export function normalizeFilename(filename: string) {
	const base = filename.replaceAll('\\', '/').split('/').pop() ?? 'document';
	const withoutControls = Array.from(base)
		.filter((character) => {
			const code = character.charCodeAt(0);
			return code >= 32 && code !== 127;
		})
		.join('');
	return withoutControls.trim().slice(0, 240) || 'document';
}

export function extensionOf(filename: string) {
	const match = normalizeFilename(filename).match(/\.([a-z0-9]{1,8})$/i);
	return match?.[1]?.toLowerCase() ?? '';
}

function hasMagicBytes(bytes: Uint8Array, mimeType: keyof typeof allowedUploadTypes) {
	if (mimeType === 'application/pdf')
		return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
	if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
	if (mimeType === 'image/png')
		return [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
	return (
		new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' &&
		new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP'
	);
}

/** PDF, JPEG, PNG or WebP up to 10 MB; extension, MIME type and magic bytes must agree. */
export async function validateUpload(file: File, maxFileSize = 10 * 1024 * 1024) {
	const filename = normalizeFilename(file.name);
	const extension = extensionOf(filename);
	const mimeType = file.type as keyof typeof allowedUploadTypes;
	if (
		!(mimeType in allowedUploadTypes) ||
		!allowedUploadTypes[mimeType].includes(extension as never)
	)
		throw new AppError('VALIDATION_ERROR', 'File type and extension do not match.', {
			safeMessage: 'Upload a PDF, JPEG, PNG, or WebP file with a matching extension.'
		});
	if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxFileSize)
		throw new AppError('VALIDATION_ERROR', 'File size is outside the configured limit.', {
			safeMessage: `Files must be smaller than ${Math.floor(maxFileSize / (1024 * 1024))} MB.`
		});
	const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
	if (!hasMagicBytes(bytes, mimeType))
		throw new AppError('VALIDATION_ERROR', 'File content does not match its declared type.', {
			safeMessage: 'The uploaded file could not be verified as a supported document.'
		});
	return { filename, extension, mimeType, byteSize: file.size };
}
