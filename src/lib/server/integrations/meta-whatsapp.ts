import type {
	IntegrationResult,
	WhatsAppDelivery,
	WhatsAppPort,
	WhatsAppTemplateRequest
} from '$lib/server/integrations';
import { getServerEnv, hasWhatsAppConfiguration } from '$lib/server/config/env';
import { EnvironmentSecretResolver, type SecretResolver } from './secrets';

export type MetaProviderConfiguration = { baseUrl: string; version: string };

type FetchLike = typeof fetch;

function failure(code: string, retryable: boolean): IntegrationResult<never> {
	return { ok: false, code, retryable };
}

function normalizeError(status: number, payload: unknown): { code: string; retryable: boolean } {
	const errorCode =
		typeof payload === 'object' &&
		payload !== null &&
		'error' in payload &&
		typeof payload.error === 'object' &&
		payload.error !== null &&
		'code' in payload.error
			? String(payload.error.code)
			: '';
	if (status === 401 || status === 403 || errorCode === '190')
		return { code: 'unauthorized', retryable: false };
	if (status === 429) return { code: 'rate_limited', retryable: true };
	if (status >= 500) return { code: 'provider_unavailable', retryable: true };
	if (errorCode === '131026') return { code: 'invalid_recipient', retryable: false };
	if (errorCode === '132000' || errorCode === '132001')
		return { code: 'invalid_template', retryable: false };
	if (status >= 400) return { code: 'invalid_configuration', retryable: false };
	return { code: 'unknown', retryable: false };
}

export class MetaWhatsAppProvider implements WhatsAppPort {
	readonly name = 'whatsapp' as const;

	constructor(
		private readonly secretResolver: SecretResolver = new EnvironmentSecretResolver(),
		private readonly fetchImpl: FetchLike = fetch,
		private readonly timeoutMs = 10_000,
		private readonly configured?: MetaProviderConfiguration
	) {}

	private configuration() {
		if (this.configured) return this.configured;
		const env = getServerEnv();
		if (!env.META_GRAPH_API_BASE_URL || !env.META_GRAPH_API_VERSION) return undefined;
		return {
			baseUrl: env.META_GRAPH_API_BASE_URL.replace(/\/$/, ''),
			version: env.META_GRAPH_API_VERSION
		};
	}

	async execute(request: WhatsAppTemplateRequest): Promise<IntegrationResult<WhatsAppDelivery>> {
		const config = this.configuration();
		if (!config || !request.connection.wabaId || !request.senderId || !request.recipientE164)
			return failure('invalid_configuration', false);
		let token: string | undefined;
		try {
			token = await this.secretResolver.resolve(request.connection.secretReferenceId);
		} catch {
			return failure('invalid_configuration', false);
		}
		if (!token) return failure('invalid_configuration', false);
		const url = `${config.baseUrl}/${config.version}/${encodeURIComponent(request.senderId)}/messages`;
		const body = {
			messaging_product: 'whatsapp',
			to: request.recipientE164,
			type: 'template',
			template: {
				name: request.templateKey,
				language: { code: request.language },
				...(request.variables.length
					? {
							components: [
								{
									type: 'body',
									parameters: request.variables.map((text) => ({ type: 'text', text }))
								}
							]
						}
					: {})
			}
		};
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
		try {
			const response = await this.fetchImpl(url, {
				method: 'POST',
				signal: controller.signal,
				headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
				body: JSON.stringify(body)
			});
			let payload: unknown = undefined;
			try {
				payload = await response.json();
			} catch {
				payload = undefined;
			}
			if (!response.ok) {
				const normalized = normalizeError(response.status, payload);
				return failure(normalized.code, normalized.retryable);
			}
			const providerMessageId =
				typeof payload === 'object' &&
				payload !== null &&
				'messages' in payload &&
				Array.isArray(payload.messages) &&
				typeof payload.messages[0] === 'object' &&
				payload.messages[0] !== null &&
				'id' in payload.messages[0]
					? String(payload.messages[0].id)
					: undefined;
			if (!providerMessageId) return failure('unknown', false);
			return { ok: true, value: { providerMessageId } };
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
}

/**
 * The two approved templates. Variables never carry health content: an OTP code, or an alert
 * line built from a patient initial, a time and a share label (see care/alerts.ts).
 */
export async function sendWhatsAppTemplate(
	kind: 'otp' | 'alert',
	recipientE164: string,
	variables: string[],
	provider: WhatsAppPort = new MetaWhatsAppProvider()
): Promise<IntegrationResult<WhatsAppDelivery>> {
	if (!hasWhatsAppConfiguration()) return failure('not_configured', false);
	const env = getServerEnv();
	const templateKey =
		kind === 'otp' ? env.META_WHATSAPP_OTP_TEMPLATE : env.META_WHATSAPP_ALERT_TEMPLATE;
	if (!templateKey) return failure('not_configured', false);
	return provider.execute({
		connection: {
			provider: 'meta',
			wabaId: env.META_WHATSAPP_WABA_ID!,
			secretReferenceId: 'env:META_WHATSAPP_ACCESS_TOKEN'
		},
		senderId: env.META_WHATSAPP_PHONE_NUMBER_ID!,
		recipientE164,
		templateKey,
		templateVersion: '1',
		language: env.META_WHATSAPP_TEMPLATE_LANGUAGE,
		variables
	});
}
