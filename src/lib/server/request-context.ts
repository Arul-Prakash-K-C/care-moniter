import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-HTTP-request cache. src/hooks.server.ts opens a fresh store for every request
 * (see requestContextStorage.run below); it is never shared or reused across requests,
 * so there is no cross-user leakage risk. Use it only for values that are safe to reuse within
 * one request; access checks still re-read membership from the database (see care/access.ts).
 */
export const requestContextStorage = new AsyncLocalStorage<Map<string, unknown>>();

export function getRequestCache<T>(key: string): T | undefined {
	return requestContextStorage.getStore()?.get(key) as T | undefined;
}

export function setRequestCache<T>(key: string, value: T): T {
	requestContextStorage.getStore()?.set(key, value);
	return value;
}
