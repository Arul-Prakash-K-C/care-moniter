import { sql } from 'drizzle-orm';
import {
	boolean,
	date,
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	unique,
	uuid
} from 'drizzle-orm/pg-core';
// Relative imports only: drizzle-kit loads this file outside Vite, where `$lib` does not resolve.
import { careDocumentTypes, factKinds, providerKinds } from '../../../types/care';
import type { EmergencyBrief, EmergencyContact } from '../../../types/care';
import { user } from './auth';

// MASTER_PROMPT section 6. Authorisation lives in care/access.ts; every table also enables RLS
// with no policy (defence in depth). Enumerations are text columns checked by the app (zod).

const ts = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid('id').primaryKey().defaultRandom();
const stamps = () => ({
	createdAt: ts('created_at').notNull().defaultNow(),
	updatedAt: ts('updated_at')
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
});
const circleRef = () =>
	uuid('circle_id')
		.notNull()
		.references(() => careCircle.id, { onDelete: 'cascade' });
const userRef = (name: string) => text(name).references(() => user.id, { onDelete: 'set null' });
const uuids = (name: string) =>
	uuid(name)
		.array()
		.notNull()
		.default(sql`'{}'::uuid[]`);

export const memberRoles = ['owner', 'contributor'] as const;
export type MemberRole = (typeof memberRoles)[number];
export const memberStatuses = ['invited', 'active', 'removed'] as const;
export type MemberStatus = (typeof memberStatuses)[number];

export const careCircle = pgTable('care_circle', {
	id: id(),
	name: text('name').notNull(),
	ownerUserId: text('owner_user_id')
		.notNull()
		.references(() => user.id),
	...stamps()
});

export const careCircleMember = pgTable(
	'care_circle_member',
	{
		id: id(),
		circleId: circleRef(),
		/** Null while an invitation by phone or email has not been accepted yet. */
		userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
		role: text('role', { enum: memberRoles }).notNull(),
		status: text('status', { enum: memberStatuses }).notNull(),
		invitedPhoneHash: text('invited_phone_hash'),
		/** Keyed hash of the lowercased invited email (see hashEmail in care/members.ts). */
		invitedEmailHash: text('invited_email_hash'),
		invitedBy: userRef('invited_by'),
		...stamps()
	},
	(t) => [
		unique('care_circle_member_circle_user').on(t.circleId, t.userId),
		index('care_circle_member_circle_idx').on(t.circleId),
		index('care_circle_member_user_idx').on(t.userId)
	]
);

export const carePatient = pgTable('care_patient', {
	id: id(),
	circleId: circleRef().unique(),
	displayName: text('display_name').notNull(),
	dateOfBirth: date('date_of_birth'),
	sex: text('sex'),
	preferredLanguage: text('preferred_language'),
	bloodGroup: text('blood_group'),
	baselineFunctionText: text('baseline_function_text'),
	devicesText: text('devices_text'),
	emergencyContacts: jsonb('emergency_contacts')
		.$type<EmergencyContact[]>()
		.notNull()
		.default(sql`'[]'::jsonb`),
	/** Set only when the owner explicitly confirms "no known allergies". */
	noKnownAllergiesConfirmedAt: ts('no_known_allergies_confirmed_at'),
	/** Normalised test names the owner pinned to the top of the brief's latest results. */
	pinnedTests: text('pinned_tests')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	...stamps()
});

export const careConsent = pgTable(
	'care_consent',
	{
		id: id(),
		circleId: circleRef(),
		subject: text('subject', { enum: ['patient_self', 'lawful_guardian'] }).notNull(),
		policyVersion: text('policy_version').notNull(),
		status: text('status', { enum: ['granted', 'withdrawn'] }).notNull(),
		grantedByUserId: userRef('granted_by_user_id'),
		grantedAt: ts('granted_at').notNull(),
		withdrawnAt: ts('withdrawn_at'),
		method: text('method', { enum: ['patient_otp', 'guardian_declaration'] }).notNull(),
		guardianRelation: text('guardian_relation'),
		...stamps()
	},
	(t) => [index('care_consent_circle_idx').on(t.circleId)]
);

export const careProvider = pgTable(
	'care_provider',
	{
		id: id(),
		circleId: circleRef(),
		name: text('name').notNull(),
		kind: text('kind', { enum: providerKinds }).notNull().default('other'),
		nickname: text('nickname'),
		city: text('city'),
		...stamps()
	},
	(t) => [index('care_provider_circle_idx').on(t.circleId)]
);

export const documentSources = [
	'caregiver_upload',
	'camera_scan',
	'whatsapp',
	'clinician_note_back',
	'simulated_abdm'
] as const;
export const documentStatuses = [
	'uploaded',
	'processing',
	'needs_review',
	'ready',
	'failed'
] as const;

export const careDocument = pgTable(
	'care_document',
	{
		id: id(),
		circleId: circleRef(),
		providerId: uuid('provider_id').references(() => careProvider.id, { onDelete: 'set null' }),
		documentType: text('document_type', { enum: careDocumentTypes }).notNull().default('other'),
		documentDate: date('document_date'),
		title: text('title').notNull(),
		source: text('source', { enum: documentSources }).notNull(),
		language: text('language'),
		pageCount: integer('page_count').notNull().default(0),
		status: text('status', { enum: documentStatuses }).notNull().default('uploaded'),
		uploadedBy: userRef('uploaded_by'),
		...stamps()
	},
	(t) => [index('care_document_circle_idx').on(t.circleId)]
);

export const careDocumentPage = pgTable(
	'care_document_page',
	{
		id: id(),
		circleId: circleRef(),
		documentId: uuid('document_id')
			.notNull()
			.references(() => careDocument.id, { onDelete: 'cascade' }),
		pageNo: integer('page_no').notNull(),
		storageKey: text('storage_key').notNull(),
		mimeType: text('mime_type').notNull(),
		byteSize: integer('byte_size').notNull(),
		sha256: text('sha256').notNull(),
		ocrText: text('ocr_text'),
		textMethod: text('text_method', { enum: ['pdf_text', 'ocr'] }),
		...stamps()
	},
	(t) => [
		unique('care_document_page_doc_page').on(t.documentId, t.pageNo),
		index('care_document_page_circle_idx').on(t.circleId),
		index('care_document_page_sha_idx').on(t.circleId, t.sha256)
	]
);

export const careProcessingJob = pgTable(
	'care_processing_job',
	{
		id: id(),
		circleId: circleRef(),
		documentId: uuid('document_id')
			.notNull()
			.references(() => careDocument.id, { onDelete: 'cascade' }),
		status: text('status', { enum: ['queued', 'running', 'done', 'failed'] })
			.notNull()
			.default('queued'),
		attempts: integer('attempts').notNull().default(0),
		leaseUntil: ts('lease_until'),
		/** Content-free code only, e.g. `provider_unavailable`. */
		errorCode: text('error_code'),
		...stamps()
	},
	(t) => [
		index('care_processing_job_circle_idx').on(t.circleId),
		index('care_processing_job_status_idx').on(t.status)
	]
);

export const factVerifications = ['auto', 'verified', 'corrected', 'rejected'] as const;
export type FactVerification = (typeof factVerifications)[number];

export const careFact = pgTable(
	'care_fact',
	{
		id: id(),
		circleId: circleRef(),
		documentId: uuid('document_id')
			.notNull()
			.references(() => careDocument.id, { onDelete: 'cascade' }),
		pageNo: integer('page_no').notNull(),
		kind: text('kind', { enum: factKinds }).notNull(),
		/** Shape per kind: factValueSchemas in $lib/types/care. */
		value: jsonb('value').$type<Record<string, unknown>>().notNull(),
		/** The extracted value before an owner correction; null unless corrected. */
		originalValue: jsonb('original_value').$type<Record<string, unknown>>(),
		sourceQuote: text('source_quote').notNull().default(''),
		confidence: numeric('confidence', { precision: 3, scale: 2, mode: 'number' })
			.notNull()
			.default(0),
		verification: text('verification', { enum: factVerifications }).notNull().default('auto'),
		verifiedBy: userRef('verified_by'),
		verifiedAt: ts('verified_at'),
		...stamps()
	},
	(t) => [
		index('care_fact_circle_idx').on(t.circleId),
		index('care_fact_document_idx').on(t.documentId)
	]
);

export const careMedication = pgTable(
	'care_medication',
	{
		id: id(),
		circleId: circleRef(),
		genericName: text('generic_name').notNull(),
		displayName: text('display_name').notNull(),
		strength: text('strength'),
		form: text('form'),
		dose: text('dose'),
		frequency: text('frequency'),
		route: text('route'),
		prescriberProviderId: uuid('prescriber_provider_id').references(() => careProvider.id, {
			onDelete: 'set null'
		}),
		firstSeenDate: date('first_seen_date'),
		lastSeenDate: date('last_seen_date'),
		status: text('status', { enum: ['unconfirmed', 'taking', 'stopped'] })
			.notNull()
			.default('unconfirmed'),
		statusSetBy: userRef('status_set_by'),
		isBloodThinning: boolean('is_blood_thinning').notNull().default(false),
		factIds: uuids('fact_ids'),
		...stamps()
	},
	(t) => [index('care_medication_circle_idx').on(t.circleId)]
);

export const careCondition = pgTable(
	'care_condition',
	{
		id: id(),
		circleId: circleRef(),
		text: text('text').notNull(),
		firstDocumentedDate: date('first_documented_date'),
		lastDocumentedDate: date('last_documented_date'),
		factIds: uuids('fact_ids'),
		verification: text('verification', { enum: factVerifications }).notNull().default('auto'),
		...stamps()
	},
	(t) => [index('care_condition_circle_idx').on(t.circleId)]
);

export const careAllergy = pgTable(
	'care_allergy',
	{
		id: id(),
		circleId: circleRef(),
		substance: text('substance').notNull(),
		reaction: text('reaction'),
		recordedBy: text('recorded_by', { enum: ['document', 'caregiver'] }).notNull(),
		factIds: uuids('fact_ids'),
		verification: text('verification', { enum: factVerifications }).notNull().default('auto'),
		...stamps()
	},
	(t) => [index('care_allergy_circle_idx').on(t.circleId)]
);

export const careLabResult = pgTable(
	'care_lab_result',
	{
		id: id(),
		circleId: circleRef(),
		testName: text('test_name').notNull(),
		normalisedTest: text('normalised_test').notNull(),
		/** As printed (text), never parsed into a judgement. */
		value: text('value').notNull(),
		unit: text('unit'),
		referenceRangeText: text('reference_range_text'),
		flagAsPrinted: text('flag_as_printed'),
		sampleDate: date('sample_date'),
		factId: uuid('fact_id').references(() => careFact.id, { onDelete: 'set null' }),
		...stamps()
	},
	(t) => [index('care_lab_result_circle_idx').on(t.circleId)]
);

export type EncounterCompleteness = {
	diagnosis: boolean;
	medication: boolean;
	advice: boolean;
	follow_up: boolean;
};

export const careEncounter = pgTable(
	'care_encounter',
	{
		id: id(),
		circleId: circleRef(),
		providerId: uuid('provider_id').references(() => careProvider.id, { onDelete: 'set null' }),
		kind: text('kind', { enum: ['admission', 'visit', 'test'] }).notNull(),
		startDate: date('start_date'),
		endDate: date('end_date'),
		documentIds: uuids('document_ids'),
		completeness: jsonb('completeness').$type<EncounterCompleteness>(),
		...stamps()
	},
	(t) => [index('care_encounter_circle_idx').on(t.circleId)]
);

export const careVoiceNote = pgTable(
	'care_voice_note',
	{
		id: id(),
		circleId: circleRef(),
		/** Null when the caregiver typed the note instead of recording it. */
		storageKey: text('storage_key'),
		language: text('language'),
		transcript: text('transcript'),
		lastSeenNormalAt: ts('last_seen_normal_at'),
		recordedBy: userRef('recorded_by'),
		...stamps()
	},
	(t) => [index('care_voice_note_circle_idx').on(t.circleId)]
);

export const careBrief = pgTable(
	'care_brief',
	{
		id: id(),
		circleId: circleRef(),
		template: text('template', { enum: ['emergency'] })
			.notNull()
			.default('emergency'),
		snapshot: jsonb('snapshot').$type<EmergencyBrief>().notNull(),
		generatedBy: userRef('generated_by'),
		generatedAt: ts('generated_at').notNull().defaultNow(),
		...stamps()
	},
	(t) => [index('care_brief_circle_idx').on(t.circleId)]
);

export const shareScopes = ['brief', 'brief_and_documents'] as const;
export type ShareScope = (typeof shareScopes)[number];

export const careShare = pgTable(
	'care_share',
	{
		id: id(),
		circleId: circleRef(),
		briefId: uuid('brief_id')
			.notNull()
			.references(() => careBrief.id, { onDelete: 'cascade' }),
		/** SHA-256 of the URL token; the token itself is never stored. */
		tokenHash: text('token_hash').notNull().unique(),
		scope: text('scope', { enum: shareScopes }).notNull(),
		label: text('label'),
		pinHash: text('pin_hash').notNull(),
		pinFailedCount: integer('pin_failed_count').notNull().default(0),
		lockedUntil: ts('locked_until'),
		expiresAt: ts('expires_at').notNull(),
		revokedAt: ts('revoked_at'),
		createdBy: userRef('created_by'),
		...stamps()
	},
	(t) => [index('care_share_circle_idx').on(t.circleId)]
);

export const careShareAccess = pgTable(
	'care_share_access',
	{
		id: id(),
		circleId: circleRef(),
		shareId: uuid('share_id')
			.notNull()
			.references(() => careShare.id, { onDelete: 'cascade' }),
		event: text('event', {
			enum: ['opened', 'pin_failed', 'source_viewed', 'note_added', 'locked', 'reviewed']
		}).notNull(),
		ipHash: text('ip_hash'),
		userAgentClass: text('user_agent_class'),
		at: ts('at').notNull().defaultNow(),
		...stamps()
	},
	(t) => [
		index('care_share_access_circle_idx').on(t.circleId),
		index('care_share_access_share_idx').on(t.shareId)
	]
);

export const careEmergencyCard = pgTable('care_emergency_card', {
	id: id(),
	circleId: circleRef().unique(),
	tokenHash: text('token_hash').notNull().unique(),
	/** Owner-chosen field keys, e.g. ['name', 'allergies']. */
	fields: jsonb('fields').$type<string[]>().notNull(),
	snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
	rotatedAt: ts('rotated_at'),
	enabled: boolean('enabled').notNull().default(true),
	...stamps()
});

export const careNoteBack = pgTable(
	'care_note_back',
	{
		id: id(),
		circleId: circleRef(),
		shareId: uuid('share_id').references(() => careShare.id, { onDelete: 'set null' }),
		text: text('text').notNull(),
		documentId: uuid('document_id').references(() => careDocument.id, { onDelete: 'set null' }),
		authorLabel: text('author_label'),
		...stamps()
	},
	(t) => [index('care_note_back_circle_idx').on(t.circleId)]
);

export const careAlert = pgTable(
	'care_alert',
	{
		id: id(),
		circleId: circleRef(),
		kind: text('kind').notNull(),
		channel: text('channel', { enum: ['whatsapp', 'email', 'in_app'] }).notNull(),
		/** Never health content: initials, times and labels only (see care/alerts.ts). */
		message: text('message').notNull(),
		sentAt: ts('sent_at'),
		status: text('status', { enum: ['sent', 'failed', 'unread', 'read'] }).notNull(),
		...stamps()
	},
	(t) => [index('care_alert_circle_idx').on(t.circleId)]
);

export const careTaskMetric = pgTable(
	'care_task_metric',
	{
		id: id(),
		circleId: circleRef(),
		task: text('task', { enum: ['build_brief', 'find_five_facts'] }).notNull(),
		mode: text('mode', { enum: ['paper', 'app'] }).notNull(),
		startedAt: ts('started_at').notNull(),
		endedAt: ts('ended_at'),
		factsFound: integer('facts_found'),
		questionsAsked: integer('questions_asked'),
		effortRating: smallint('effort_rating'),
		notes: text('notes'),
		...stamps()
	},
	(t) => [index('care_task_metric_circle_idx').on(t.circleId)]
);

export const careAuditEvent = pgTable(
	'care_audit_event',
	{
		id: id(),
		/** Nullable so content-free audit rows survive circle deletion. */
		circleId: uuid('circle_id').references(() => careCircle.id, { onDelete: 'set null' }),
		actorUserId: userRef('actor_user_id'),
		eventType: text('event_type').notNull(),
		resourceType: text('resource_type'),
		resourceId: text('resource_id'),
		metadata: jsonb('metadata')
			.$type<Record<string, string | number | boolean | null>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		requestId: text('request_id'),
		...stamps()
	},
	(t) => [index('care_audit_event_circle_idx').on(t.circleId)]
);

/** Fixed-window counters for care/rate-limit.ts (works across serverless instances). */
export const careRateLimit = pgTable(
	'care_rate_limit',
	{
		key: text('key').notNull(),
		windowStart: ts('window_start').notNull(),
		count: integer('count').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.key, t.windowStart] })]
);

export const careSchema = {
	careCircle,
	careCircleMember,
	carePatient,
	careConsent,
	careProvider,
	careDocument,
	careDocumentPage,
	careProcessingJob,
	careFact,
	careMedication,
	careCondition,
	careAllergy,
	careLabResult,
	careEncounter,
	careVoiceNote,
	careBrief,
	careShare,
	careShareAccess,
	careEmergencyCard,
	careNoteBack,
	careAlert,
	careTaskMetric,
	careAuditEvent,
	careRateLimit
};
