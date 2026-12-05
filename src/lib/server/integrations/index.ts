export type IntegrationName = 'whatsapp' | 'ai' | 'storage' | 'speech';

export type IntegrationResult<T> =
	{ ok: true; value: T } | { ok: false; code: string; retryable: boolean };

export type WhatsAppTemplateRequest = {
	connection: {
		provider: 'meta';
		wabaId: string;
		secretReferenceId: string;
	};
	senderId: string;
	recipientE164: string;
	templateKey: string;
	templateVersion: string;
	language: string;
	variables: ReadonlyArray<string>;
};

export type WhatsAppDelivery = { providerMessageId: string };

export interface IntegrationHealth {
	name: IntegrationName;
	configured: boolean;
	lastCheckedAt?: string;
}

export interface ExternalIntegration<TRequest, TResponse> {
	readonly name: IntegrationName;
	execute(request: TRequest): Promise<IntegrationResult<TResponse>>;
}

/** Provider ports keep vendor-specific SDKs out of domain modules. */
export interface WhatsAppPort extends ExternalIntegration<
	WhatsAppTemplateRequest,
	WhatsAppDelivery
> {
	readonly name: 'whatsapp';
}
