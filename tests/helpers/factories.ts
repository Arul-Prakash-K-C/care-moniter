import { randomUUID } from 'node:crypto';
import type { Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import {
	careCircle,
	careCircleMember,
	careConsent,
	careDocument,
	careDocumentPage,
	careFact,
	carePatient,
	type MemberRole,
	type MemberStatus
} from '$lib/server/db/schema/care';
import type { CareDocumentType, FactKind } from '$lib/types/care';

let phoneCounter = 0;

/** A Better Auth user row (as if signed up by phone OTP). */
export async function createUser(db: Database, phone?: string) {
	phoneCounter += 1;
	const phoneNumber =
		phone ??
		`+9198${String(Date.now() % 1e6).padStart(6, '0')}${String(phoneCounter).padStart(2, '0')}`;
	const [row] = await db
		.insert(user)
		.values({
			id: randomUUID(),
			name: 'Test user',
			email: `${phoneNumber.replace(/\D/g, '')}@phone.carethread.invalid`,
			phoneNumber,
			phoneNumberVerified: true
		})
		.returning();
	return row;
}

/** A circle owned by `ownerUserId`, with an active owner membership, a patient and granted consent. */
export async function createCircle(
	db: Database,
	ownerUserId: string,
	opts: { name?: string; patientName?: string; dateOfBirth?: string } = {}
) {
	const [circle] = await db
		.insert(careCircle)
		.values({ name: opts.name ?? 'Test circle', ownerUserId })
		.returning();
	await db
		.insert(careCircleMember)
		.values({ circleId: circle.id, userId: ownerUserId, role: 'owner', status: 'active' });
	const [patient] = await db
		.insert(carePatient)
		.values({
			circleId: circle.id,
			displayName: opts.patientName ?? 'S. Raman (synthetic)',
			dateOfBirth: opts.dateOfBirth ?? '1962-04-10',
			sex: 'male',
			preferredLanguage: 'ta'
		})
		.returning();
	const [consent] = await db
		.insert(careConsent)
		.values({
			circleId: circle.id,
			subject: 'lawful_guardian',
			policyVersion: 'v1',
			status: 'granted',
			grantedByUserId: ownerUserId,
			grantedAt: new Date(),
			method: 'guardian_declaration',
			guardianRelation: 'daughter'
		})
		.returning();
	return { circle, patient, consent };
}

export async function addMember(
	db: Database,
	circleId: string,
	userId: string,
	role: MemberRole = 'contributor',
	status: MemberStatus = 'active'
) {
	const [row] = await db
		.insert(careCircleMember)
		.values({ circleId, userId, role, status })
		.returning();
	return row;
}

/** A document with `pages` stored pages (storage keys are fake; nothing is written to storage). */
export async function createDocument(
	db: Database,
	circleId: string,
	opts: {
		title?: string;
		documentType?: CareDocumentType;
		documentDate?: string;
		pages?: number;
		status?: (typeof careDocument.$inferInsert)['status'];
		uploadedBy?: string;
	} = {}
) {
	const pageCount = opts.pages ?? 1;
	const [document] = await db
		.insert(careDocument)
		.values({
			circleId,
			title: opts.title ?? 'Discharge summary',
			documentType: opts.documentType ?? 'discharge_summary',
			documentDate: opts.documentDate ?? '2025-03-14',
			source: 'caregiver_upload',
			pageCount,
			status: opts.status ?? 'ready',
			uploadedBy: opts.uploadedBy
		})
		.returning();
	const pages = pageCount
		? await db
				.insert(careDocumentPage)
				.values(
					Array.from({ length: pageCount }, (_, index) => ({
						circleId,
						documentId: document.id,
						pageNo: index + 1,
						storageKey: `circles/${circleId}/documents/${document.id}/page-${index + 1}.png`,
						mimeType: 'image/png',
						byteSize: 1024,
						sha256: randomUUID().replaceAll('-', '')
					}))
				)
				.returning()
		: [];
	return { document, pages };
}

export async function createFact(
	db: Database,
	circleId: string,
	documentId: string,
	opts: {
		kind?: FactKind;
		value?: Record<string, unknown>;
		pageNo?: number;
		sourceQuote?: string;
		confidence?: number;
		verification?: (typeof careFact.$inferInsert)['verification'];
	} = {}
) {
	const [row] = await db
		.insert(careFact)
		.values({
			circleId,
			documentId,
			pageNo: opts.pageNo ?? 1,
			kind: opts.kind ?? 'medication',
			value: opts.value ?? {
				name_as_written: 'Tab. Clopidogrel',
				strength: '75 mg',
				frequency: 'OD'
			},
			sourceQuote: opts.sourceQuote ?? 'Tab. Clopidogrel 75 mg OD',
			confidence: opts.confidence ?? 0.95,
			verification: opts.verification ?? 'auto'
		})
		.returning();
	return row;
}
