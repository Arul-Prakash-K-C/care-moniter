export type AppErrorCode =
	| 'VALIDATION_ERROR'
	| 'UNAUTHENTICATED'
	| 'UNAUTHORIZED'
	| 'NOT_FOUND'
	| 'CONFLICT'
	| 'USAGE_LIMIT'
	| 'INTEGRATION_FAILURE'
	| 'INTERNAL_ERROR';

const userFacingCodes = new Set<AppErrorCode>(['VALIDATION_ERROR', 'CONFLICT', 'NOT_FOUND']);

export class AppError extends Error {
	readonly status: number;
	readonly code: AppErrorCode;
	readonly safeMessage: string;
	readonly details?: Record<string, string>;

	constructor(
		code: AppErrorCode,
		message: string,
		options: { status?: number; safeMessage?: string; details?: Record<string, string> } = {}
	) {
		super(message);
		this.name = 'AppError';
		this.code = code;
		this.status = options.status ?? statusFor(code);
		// Validation, conflict and not-found messages are written for the person using the app
		// ("Choose a file to upload.") and are what they need to fix the
		// request, so they are shown as-is. Auth, rate-limit, integration and internal errors
		// can name permissions, entitlements or systems, so those keep a generic message.
		this.safeMessage =
			options.safeMessage ?? (userFacingCodes.has(code) ? message : defaultSafeMessage(code));
		this.details = options.details;
	}
}

function statusFor(code: AppErrorCode) {
	return {
		VALIDATION_ERROR: 400,
		UNAUTHENTICATED: 401,
		UNAUTHORIZED: 403,
		NOT_FOUND: 404,
		CONFLICT: 409,
		USAGE_LIMIT: 429,
		INTEGRATION_FAILURE: 502,
		INTERNAL_ERROR: 500
	}[code];
}

function defaultSafeMessage(code: AppErrorCode) {
	return {
		VALIDATION_ERROR: 'Please check the submitted information.',
		UNAUTHENTICATED: 'Please sign in to continue.',
		UNAUTHORIZED: 'You do not have permission to perform this action.',
		NOT_FOUND: 'The requested resource was not found.',
		CONFLICT: 'The request conflicts with the current state.',
		USAGE_LIMIT: 'Too many attempts. Please wait a few minutes and try again.',
		INTEGRATION_FAILURE: 'A connected service is temporarily unavailable.',
		INTERNAL_ERROR: 'Something went wrong. Please try again.'
	}[code];
}

export function isAppError(value: unknown): value is AppError {
	if (value instanceof AppError) return true;
	if (
		typeof value === 'object' &&
		value !== null &&
		('name' in value || 'code' in value) &&
		((value as { name?: string }).name === 'AppError' ||
			typeof (value as { code?: string }).code === 'string') &&
		'status' in value &&
		'safeMessage' in value
	) {
		return true;
	}
	return false;
}
