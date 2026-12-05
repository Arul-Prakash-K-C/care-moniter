import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { DEMO_PHONES, placeholderEmail } from '$lib/server/auth';
import { getActiveMembership } from '$lib/server/care/access';
import { createCircleWithPatient } from '$lib/server/care/circles';
import { recordGuardianConsent } from '$lib/server/care/consent';
import { createUploadedDocument } from '$lib/server/care/documents';
import { processDocument } from '$lib/server/care/processing';
import { getDocumentIntelligenceProvider } from '$lib/server/document-intelligence/provider';
import { isDemoMode } from '$lib/server/config/env';
import { getDb } from '$lib/server/db';
import { closeDb } from '$lib/server/db/connection';
import { user } from '$lib/server/db/schema/auth';
import { careCircleMember } from '$lib/server/db/schema/care';
import { PATIENT, renderRecordPdf, syntheticRecords } from './synthetic/records';

// Loaded by scripts/seed.ts through Vite. Creates Priya (owner), Karthik (contributor), the
// circle, the patient, granted consent, and every synthetic document ingested through the real
// upload and processing pipeline in demo fallback (seed facts from scripts/seed-facts.json).

const [PRIYA_PHONE, KARTHIK_PHONE] = DEMO_PHONES;

async function ensureUser(phone: string, name: string) {
	const db = getDb();
	const [existing] = await db.select().from(user).where(eq(user.phoneNumber, phone)).limit(1);
	if (existing) return existing;
	// The same row Better Auth's phone plugin creates on first OTP sign-in.
	const [created] = await db
		.insert(user)
		.values({
			id: randomUUID(),
			name,
			email: placeholderEmail(phone),
			phoneNumber: phone,
			phoneNumberVerified: true
		})
		.returning();
	return created;
}

export async function seedDemoCircle({ skip = [] as string[] } = {}) {
	if (getDocumentIntelligenceProvider().name !== 'unavailable' || !isDemoMode())
		throw new Error('The seed runs only in demo fallback (no AI provider, DEMO_MODE=true).');
	const unknown = skip.filter((key) => !syntheticRecords.some((record) => record.key === key));
	if (unknown.length) throw new Error(`Unknown --skip key: ${unknown.join(', ')}`);

	const db = getDb();
	try {
		const priya = await ensureUser(PRIYA_PHONE, 'Priya');
		// Idempotent: an existing demo circle is left exactly as it is.
		if (await getActiveMembership(db, priya.id))
			return 'The demo circle already exists; nothing changed. Delete .data/db and run db:migrate to start again.';
		const karthik = await ensureUser(KARTHIK_PHONE, 'Karthik');
		if (await getActiveMembership(db, karthik.id))
			throw new Error('Karthik already belongs to another circle; reset the database first.');

		const circle = await createCircleWithPatient(db, priya.id, {
			circleName: 'Raman family (synthetic)',
			displayName: PATIENT.displayName,
			dateOfBirth: PATIENT.dateOfBirth,
			sex: PATIENT.sex,
			preferredLanguage: PATIENT.preferredLanguage,
			bloodGroup: PATIENT.bloodGroup,
			contactName: 'Priya',
			contactRelation: 'Daughter',
			contactPhone: PRIYA_PHONE
		});
		await recordGuardianConsent(db, {
			circleId: circle.id,
			userId: priya.id,
			relation: 'Daughter'
		});
		await db
			.insert(careCircleMember)
			.values({ circleId: circle.id, userId: karthik.id, role: 'contributor', status: 'active' });

		const access = { userId: priya.id, circleId: circle.id, role: 'owner' as const };
		let ready = 0;
		let failed = 0;
		for (const record of syntheticRecords) {
			if (skip.includes(record.key)) continue;
			const bytes = await renderRecordPdf(record);
			const file = new File([bytes as BlobPart], `${record.key}.pdf`, {
				type: 'application/pdf'
			});
			const { documentId } = await createUploadedDocument(db, access, {
				files: [file],
				title: record.key,
				source: 'caregiver_upload'
			});
			if ((await processDocument(db, documentId)) === 'done') ready += 1;
			else failed += 1;
		}
		if (failed) throw new Error(`${failed} synthetic documents failed processing.`);
		return `Seeded the demo circle: Priya ${PRIYA_PHONE} (owner), Karthik ${KARTHIK_PHONE} (contributor), ${ready} documents.`;
	} finally {
		await closeDb(db);
	}
}
