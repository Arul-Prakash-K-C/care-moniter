/**
 * Network-level database failures (a Neon connection that times out, is reset, or cannot be
 * resolved) that are worth one quick retry. Query errors such as a constraint violation or bad
 * SQL are never transient and are not retried.
 */
export function isTransientDbError(err: unknown): boolean {
	for (let current: unknown = err, depth = 0; current && depth < 5; depth++) {
		const message =
			(current as Error)?.message ??
			(current as { cause?: { message?: string } })?.cause?.message ??
			(current as { error?: { message?: string } })?.error?.message ??
			String(current);
		const code = (current as { code?: unknown })?.code;
		if (
			/Connection terminated|connection timeout|timeout exceeded|connection reset|WebSocket was closed|closed before the connection|fetch failed|ENOTFOUND|getaddrinfo|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|UND_ERR_CONNECT_TIMEOUT|SESSION_LOOKUP_TIMEOUT/i.test(
				message
			) ||
			(typeof code === 'string' &&
				/^(ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|UND_ERR_)/.test(code))
		)
			return true;
		if (typeof current === 'object' && current !== null) {
			const symbols = Object.getOwnPropertySymbols(current);
			for (const sym of symbols) {
				const symVal = String((current as Record<symbol, unknown>)[sym] ?? '');
				if (
					/WebSocket was closed|closed before the connection|timeout exceeded|Connection terminated/i.test(
						symVal
					)
				) {
					return true;
				}
			}
		}
		// Drizzle wraps the driver error as `cause` ("Failed query: ..."), so look underneath.
		current = (current as { cause?: unknown })?.cause;
	}
	return false;
}

/** Runs `task`, retrying once after a short pause when it fails with a transient DB error. */
export async function retryTransient<T>(task: () => PromiseLike<T>, delayMs = 300): Promise<T> {
	try {
		return await task();
	} catch (err) {
		if (!isTransientDbError(err)) throw err;
		await new Promise((resolve) => setTimeout(resolve, delayMs));
		return task();
	}
}
