export interface SecretResolver {
	resolve(reference: string): Promise<string | undefined>;
}

/**
 * Resolves secrets from the server environment (Vercel encrypted env in production). Only an
 * explicit env reference is supported; arbitrary environment names are never accepted.
 */
export class EnvironmentSecretResolver implements SecretResolver {
	async resolve(reference: string) {
		if (reference !== 'env:META_WHATSAPP_ACCESS_TOKEN') return undefined;
		const { getServerEnv } = await import('$lib/server/config/env');
		return getServerEnv().META_WHATSAPP_ACCESS_TOKEN;
	}
}
