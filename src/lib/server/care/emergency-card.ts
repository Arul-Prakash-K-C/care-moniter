import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { recordAuditEvent } from '$lib/server/audit';
import type { Database } from '$lib/server/db';
import { AppError } from '$lib/server/errors';
import { careAuditEvent, careEmergencyCard, carePatient } from '$lib/server/db/schema/care';
import { sendAlert } from './alerts';
import { hasGrantedConsent } from './consent';
import { buildEmergencyBrief } from './brief/build-brief';
import {
	BRIEF_NOTICE,
	type BriefLine,
	type EmergencyBrief,
	type EmergencyContact
} from '$lib/types/care';

// MASTER_PROMPT section 10. Opened with no PIN by design, so it holds only the fields the owner
// picked, frozen at save time, and no links to source documents.

export const cardFields = [
	'name',
	'age',
	'conditions',
	'allergies',
	'bloodThinning',
	'otherMedicines',
	'bloodGroup',
	'preferredLanguage',
	'emergencyContacts'
] as const;
export type CardField = (typeof cardFields)[number];

export const cardFieldsInput = z
	.array(z.enum(cardFields, { error: 'Choose fields from the list.' }))
	.min(1, 'Choose at least one field for the card.')
	.transform((fields) => cardFields.filter((field) => fields.includes(field)));

/** A brief line without its source: the card cannot open documents. */
export type CardLine = Pick<BriefLine, 'text' | 'verification'>;
export type CardSnapshot = {
	generatedAt: string;
	notice: string;
	name?: string;
	age?: number | null;
	bloodGroup?: string | null;
	preferredLanguage?: string | null;
	allergies?: Omit<EmergencyBrief['allergies'], 'lines'> & { lines: CardLine[] };
	conditions?: CardLine[];
	bloodThinning?: CardLine[];
	otherMedicines?: CardLine[];
	emergencyContacts?: EmergencyContact[];
};

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VIEW_ACTION = 'emergency_card.viewed';

export function hashCardToken(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

function newToken() {
	const token = randomBytes(32).toString('base64url');
	return { token, tokenHash: hashCardToken(token) };
}

const strip = (lines: BriefLine[]): CardLine[] =>
	lines.map(({ text, verification }) => ({ text, verification }));

export async function buildCardSnapshot(
	db: Database,
	circleId: string,
	fields: readonly CardField[],
	now = new Date()
): Promise<CardSnapshot> {
	const brief = await buildEmergencyBrief(db, circleId, now);
	const [patient] = await db
		.select({ bloodGroup: carePatient.bloodGroup })
		.from(carePatient)
		.where(eq(carePatient.circleId, circleId))
		.limit(1);
	const has = (field: CardField) => fields.includes(field);
	return {
		generatedAt: now.toISOString(),
		notice: BRIEF_NOTICE,
		...(has('name') ? { name: brief.header.name } : {}),
		...(has('age') ? { age: brief.header.age } : {}),
		...(has('bloodGroup') ? { bloodGroup: patient?.bloodGroup ?? null } : {}),
		...(has('preferredLanguage') ? { preferredLanguage: brief.header.preferredLanguage } : {}),
		...(has('allergies')
			? { allergies: { ...brief.allergies, lines: strip(brief.allergies.lines) } }
			: {}),
		...(has('bloodThinning') ? { bloodThinning: strip(brief.bloodThinning) } : {}),
		...(has('conditions') ? { conditions: strip(brief.conditions) } : {}),
		...(has('otherMedicines') ? { otherMedicines: strip(brief.otherMedicines) } : {}),
		...(has('emergencyContacts') ? { emergencyContacts: brief.header.emergencyContacts } : {})
	};
}

export async function getCard(db: Database, circleId: string) {
	const [card] = await db
		.select()
		.from(careEmergencyCard)
		.where(eq(careEmergencyCard.circleId, circleId))
		.limit(1);
	return card ?? null;
}

type Actor = { circleId: string; userId: string; requestId?: string };

async function audit(db: Database, actor: Actor, action: string, cardId: string, metadata = {}) {
	await recordAuditEvent(db, {
		action,
		actorId: actor.userId,
		circleId: actor.circleId,
		resourceType: 'emergency_card',
		resourceId: cardId,
		requestId: actor.requestId,
		metadata
	});
}

/**
 * Saves the field choice and a fresh snapshot. The first save creates the card and returns its
 * token (shown once; only its hash is stored). Later saves keep the token and return null.
 */
export async function saveCard(db: Database, actor: Actor, fields: CardField[]) {
	if (!(await hasGrantedConsent(db, actor.circleId)))
		throw new AppError('CONFLICT', 'Consent is needed before the emergency card can be used.');
	const snapshot = await buildCardSnapshot(db, actor.circleId, fields);
	const existing = await getCard(db, actor.circleId);
	if (existing) {
		await db
			.update(careEmergencyCard)
			.set({ fields, snapshot })
			.where(eq(careEmergencyCard.id, existing.id));
		await audit(db, actor, 'emergency_card.saved', existing.id, { fieldCount: fields.length });
		return { token: null };
	}
	const { token, tokenHash } = newToken();
	const [card] = await db
		.insert(careEmergencyCard)
		.values({ circleId: actor.circleId, tokenHash, fields, snapshot, enabled: true })
		.returning({ id: careEmergencyCard.id });
	await audit(db, actor, 'emergency_card.created', card.id, { fieldCount: fields.length });
	return { token };
}

/** Replaces the token (the old QR stops working at once). `enable` also turns the card back on. */
export async function rotateCard(db: Database, actor: Actor, opts: { enable?: boolean } = {}) {
	if (opts.enable && !(await hasGrantedConsent(db, actor.circleId)))
		throw new AppError('CONFLICT', 'Consent is needed before the emergency card can be used.');
	const card = await getCard(db, actor.circleId);
	if (!card) return null;
	const { token, tokenHash } = newToken();
	await db
		.update(careEmergencyCard)
		.set({ tokenHash, rotatedAt: new Date(), ...(opts.enable ? { enabled: true } : {}) })
		.where(eq(careEmergencyCard.id, card.id));
	await audit(
		db,
		actor,
		opts.enable ? 'emergency_card.enabled' : 'emergency_card.rotated',
		card.id
	);
	return { token };
}

export async function disableCard(db: Database, actor: Actor) {
	const card = await getCard(db, actor.circleId);
	if (!card) return false;
	await db
		.update(careEmergencyCard)
		.set({ enabled: false })
		.where(eq(careEmergencyCard.id, card.id));
	await audit(db, actor, 'emergency_card.disabled', card.id);
	return true;
}

/** True when `token` is the current token of this circle's enabled card. */
export async function isCurrentCardToken(db: Database, circleId: string, token: string) {
	if (!TOKEN_PATTERN.test(token)) return false;
	const card = await getCard(db, circleId);
	if (!card?.enabled) return false;
	const a = Buffer.from(card.tokenHash, 'hex');
	const b = Buffer.from(hashCardToken(token), 'hex');
	return a.length === b.length && timingSafeEqual(a, b);
}

function userAgentClass(userAgent: string | null) {
	if (!userAgent) return 'unknown';
	return /mobile|android|iphone|ipad/i.test(userAgent) ? 'mobile' : 'desktop';
}

/** `HH:MM` in India time, for alert text. */
function istTime(date: Date) {
	return new Date(date.getTime() + 330 * 60_000).toISOString().slice(11, 16);
}

/**
 * Opens a card by its URL token. Unknown, rotated-away and disabled tokens all return null
 * (fail closed, same answer for each). Logs every view; alerts the owner at most once per
 * 10 minutes per card, with the patient's initial and the time only (no health content).
 */
export async function openCard(
	db: Database,
	token: string,
	context: { userAgent: string | null; requestId?: string },
	now = new Date()
) {
	if (!TOKEN_PATTERN.test(token)) return null;
	const [card] = await db
		.select({
			id: careEmergencyCard.id,
			circleId: careEmergencyCard.circleId,
			enabled: careEmergencyCard.enabled,
			snapshot: careEmergencyCard.snapshot,
			patientName: carePatient.displayName
		})
		.from(careEmergencyCard)
		.leftJoin(carePatient, eq(carePatient.circleId, careEmergencyCard.circleId))
		.where(eq(careEmergencyCard.tokenHash, hashCardToken(token)))
		.limit(1);
	if (!card || !card.enabled) return null;
	if (!(await hasGrantedConsent(db, card.circleId))) return null;

	await recordAuditEvent(db, {
		action: VIEW_ACTION,
		circleId: card.circleId,
		resourceType: 'emergency_card',
		resourceId: card.id,
		requestId: context.requestId,
		metadata: { userAgentClass: userAgentClass(context.userAgent) }
	});
	const initial = card.patientName?.trim().charAt(0).toUpperCase();
	await sendAlert(
		db,
		card.circleId,
		'emergency_card_viewed',
		`${initial ? `${initial}.'s` : "The patient's"} CareThread emergency card was viewed at ${istTime(now)} IST.`,
		`card:${card.id}`
	);
	return card.snapshot as CardSnapshot;
}

/** The latest card views (times and device class only) for the owner's access log. */
export async function recentCardViews(db: Database, circleId: string, limit = 10) {
	const rows = await db
		.select({ at: careAuditEvent.createdAt, metadata: careAuditEvent.metadata })
		.from(careAuditEvent)
		.where(and(eq(careAuditEvent.circleId, circleId), eq(careAuditEvent.eventType, VIEW_ACTION)))
		.orderBy(desc(careAuditEvent.createdAt))
		.limit(limit);
	return rows.map((row) => ({
		at: row.at.toISOString(),
		device: String(row.metadata.userAgentClass ?? 'unknown')
	}));
}
