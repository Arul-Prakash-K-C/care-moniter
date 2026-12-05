export type SafeLogContext = {
	requestId?: string;
	actorId?: string;
	circleId?: string;
	resourceType?: string;
	resourceId?: string;
	eventType?: string;
	/** SvelteKit route id (e.g. /app/documents/[id]) — a pattern, never a concrete URL. */
	routeId?: string | null;
	method?: string;
	/** Error class name only; messages can contain PHI and are never logged. */
	errorName?: string;
};

/** Deliberately small logger boundary. Callers must pass identifiers, never PHI/PII. */
export function safeLog(
	level: 'info' | 'warn' | 'error',
	message: string,
	context: SafeLogContext = {}
) {
	const entry = { level, message, ...context, timestamp: new Date().toISOString() };
	if (level === 'error') console.error(entry);
	else if (level === 'warn') console.warn(entry);
	else console.info(entry);
}
