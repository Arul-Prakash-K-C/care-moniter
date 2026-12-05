import type { IntegrationResult } from '$lib/server/integrations';
import { getServerEnv } from '$lib/server/config/env';

export const RESEND_URL = 'https://api.resend.com/emails';

/** Plain text only. Never put health content in `subject` or `text`. */
export type EmailMessage = { to: string; subject: string; text: string };
export type EmailDelivery = { providerMessageId: string };

function failure(code: string, retryable: boolean): IntegrationResult<never> {
	return { ok: false, code, retryable };
}

function normalizeError(status: number): { code: string; retryable: boolean } {
	if (status === 401 || status === 403) return { code: 'unauthorized', retryable: false };
	if (status === 422) return { code: 'invalid_request', retryable: false };
	if (status === 429) return { code: 'rate_limited', retryable: true };
	if (status >= 500) return { code: 'provider_unavailable', retryable: true };
	return { code: 'invalid_configuration', retryable: false };
}

/**
 * Sends one email through Resend's REST API with the built-in fetch. Errors carry safe codes
 * only: the address, the body and the API key never leave this function.
 */
export async function sendEmail(
	message: EmailMessage,
	fetchImpl: typeof fetch = fetch,
	timeoutMs = 10_000
): Promise<IntegrationResult<EmailDelivery>> {
	const { RESEND_API_KEY: key, EMAIL_FROM: from } = getServerEnv();
	if (!key || !from) return failure('not_configured', false);
	if (!message.to) return failure('invalid_request', false);
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetchImpl(RESEND_URL, {
			method: 'POST',
			signal: controller.signal,
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
			body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text })
		});
		if (!response.ok) {
			const normalized = normalizeError(response.status);
			return failure(normalized.code, normalized.retryable);
		}
		let payload: unknown;
		try {
			payload = await response.json();
		} catch {
			payload = undefined;
		}
		const id =
			typeof payload === 'object' && payload !== null && 'id' in payload
				? String(payload.id)
				: undefined;
		if (!id) return failure('unknown', false);
		return { ok: true, value: { providerMessageId: id } };
	} catch (error) {
		return failure(
			error instanceof DOMException && error.name === 'AbortError'
				? 'timeout'
				: 'provider_unavailable',
			true
		);
	} finally {
		clearTimeout(timeout);
	}
}
