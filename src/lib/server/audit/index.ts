import { safeLog, type SafeLogContext } from '$lib/server/logging';
import type { Database } from '$lib/server/db';
import { careAuditEvent } from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';

export type AuditEvent = SafeLogContext & {
	action: string;
	resourceType?: string;
	resourceId?: string;
};

export interface AuditSink {
	record(event: AuditEvent): Promise<void>;
}

export class StructuredAuditSink implements AuditSink {
	async record(event: AuditEvent) {
		safeLog('info', 'audit_event', { ...event, eventType: event.action });
	}
}

const forbiddenMetadataKeys =
	/note|diagnos|prescription|medic|lab|allerg|condition|transcript|quote|phone|email|address|name|token|^pin|pinHash|otp|password|abha|file|fhir|payload|secret|credential|raw/i;

/** Audit metadata is identifiers, counts and flags only; a key that hints at PHI is refused. */
export function sanitizeAuditMetadata(metadata: Record<string, unknown> = {}) {
	const output: Record<string, string | number | boolean | null> = {};
	for (const [key, value] of Object.entries(metadata)) {
		if (forbiddenMetadataKeys.test(key)) {
			throw new AppError('VALIDATION_ERROR', `Sensitive audit metadata key rejected: ${key}`, {
				safeMessage: 'Something went wrong. Please try again.'
			});
		}
		if (
			value === null ||
			typeof value === 'string' ||
			typeof value === 'number' ||
			typeof value === 'boolean'
		) {
			output[key] = typeof value === 'string' ? value.slice(0, 200) : value;
		}
	}
	return output;
}

/** Append-only persistence path. There is intentionally no update/delete API. */
export async function recordAuditEvent(
	db: Database,
	event: AuditEvent & { metadata?: Record<string, unknown> }
) {
	await db.insert(careAuditEvent).values({
		actorUserId: event.actorId,
		circleId: event.circleId,
		eventType: event.action,
		resourceType: event.resourceType,
		resourceId: event.resourceId,
		metadata: sanitizeAuditMetadata(event.metadata),
		requestId: event.requestId
	});
}
