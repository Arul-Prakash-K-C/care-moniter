import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { DEMO_OTP, DEMO_PHONES, placeholderEmail } from '$lib/server/auth';
import { getActiveMembership, type CircleAccess } from '$lib/server/care/access';
import { createCircleWithPatient } from '$lib/server/care/circles';
import {
	completePatientOtp,
	recordGuardianConsent,
	startPatientOtp
} from '$lib/server/care/consent';
import { deleteCircle } from '$lib/server/care/delete';
import { createUploadedDocument, reviewFact } from '$lib/server/care/documents';
import { cardFields, saveCard } from '$lib/server/care/emergency-card';
import { setMedicationStatus } from '$lib/server/care/medications';
import { inviteMember } from '$lib/server/care/members';
import { startTask, stopTask } from '$lib/server/care/metrics';
import { addNoteBack } from '$lib/server/care/note-back';
import { processDocument } from '$lib/server/care/processing';
import {
	createShare,
	hashPin,
	logShareAccess,
	revokeShare,
	shareAlertParts,
	type RequestMeta
} from '$lib/server/care/shares';
import { saveVoiceNote } from '$lib/server/care/voice-notes';
import { getDocumentIntelligenceProvider } from '$lib/server/document-intelligence/provider';
import { getServerEnv, isDemoMode } from '$lib/server/config/env';
import { getDb, type Database } from '$lib/server/db';
import { closeDb } from '$lib/server/db/connection';
import { user } from '$lib/server/db/schema/auth';
import {
	careAlert,
	careCircle,
	careCircleMember,
	careDocument,
	careFact,
	careLabResult,
	careMedication,
	carePatient,
	careShare
} from '$lib/server/db/schema/care';
import {
	LAKSHMI,
	PATIENT,
	allSyntheticRecords,
	lakshmiRecords,
	renderRecordPdf,
	syntheticRecords,
	type SyntheticRecord
} from './synthetic/records';

// Loaded by scripts/seed.ts through Vite. The two-patient family demo (docs/DEMO_DATA.md): Priya
// owns both circles (her father S. Raman and her mother R. Lakshmi); every document goes through
// the real upload and processing pipeline in demo fallback (seed facts from
// scripts/seed-facts.json); everything else goes through the app's own services. Only the
// database (getDb) and the storage provider are used, so it works on PGlite + local disk and on
// Postgres + S3 alike.

const [PRIYA_PHONE, KARTHIK_PHONE, LAKSHMI_PHONE, ANITHA_PHONE, MEENA_PHONE] = DEMO_PHONES;

/**
 * Known PINs for the two demo share links, set by the seed only (the app always makes a random
 * PIN). They are synthetic-demo credentials, printed by the seed and listed in docs/DEMO_DATA.md.
 */
export const DEMO_SHARE_PINS = { raman: '2468', lakshmi: '1357' } as const;

/** No real address or device: the access log rows only need an event and a device class. */
const clinicianMeta: RequestMeta = { ipHash: null, userAgentClass: 'mobile' };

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

/**
 * `--reset-demo`: deletes every circle owned by a demo-phone account, with all its rows and
 * stored objects (deleteCircle, through the storage provider). A circle owned by anyone else is
 * never touched, even if a demo account is a member of it.
 */
async function resetDemoCircles(db: Database) {
	const demoUsers = await db
		.select({ id: user.id })
		.from(user)
		.where(inArray(user.phoneNumber, [...DEMO_PHONES]));
	if (!demoUsers.length) return { circles: 0, objects: 0 };
	const circles = await db
		.select({ id: careCircle.id, ownerUserId: careCircle.ownerUserId })
		.from(careCircle)
		.where(
			inArray(
				careCircle.ownerUserId,
				demoUsers.map((row) => row.id)
			)
		);
	let objects = 0;
	for (const circle of circles)
		objects += (await deleteCircle(db, { circleId: circle.id, actorId: circle.ownerUserId }))
			.objectsRemoved;
	return { circles: circles.length, objects };
}

async function ingest(
	db: Database,
	access: CircleAccess,
	records: SyntheticRecord[],
	skip: string[]
) {
	let ready = 0;
	for (const record of records) {
		if (skip.includes(record.key)) continue;
		const bytes = await renderRecordPdf(record);
		const file = new File([bytes as BlobPart], `${record.key}.pdf`, { type: 'application/pdf' });
		const { documentId } = await createUploadedDocument(db, access, {
			files: [file],
			title: record.key,
			source: 'caregiver_upload'
		});
		if ((await processDocument(db, documentId)) !== 'done')
			throw new Error(`The synthetic document ${record.key} failed processing.`);
		ready += 1;
	}
	return ready;
}

type ActivityPlan = {
	/** Medicine facts from documents whose title starts with one of these are confirmed. */
	verifyMedicinesFrom: string[];
	taking: string[];
	stopped: string;
	pinned: string[];
	shareLabel: string;
	pin: string;
	noteBack: string;
	voiceNote?: { userId: string; transcript: string };
};

/** Review decisions, medicine answers, pins, shares with a log and a note back, the card, alerts, metrics. */
async function seedActivity(db: Database, access: CircleAccess, plan: ActivityPlan) {
	// Review: every allergy and the medicines from the chosen documents are confirmed. The rest
	// (GP prescriptions, the unreadable line) stay in the review queue.
	const facts = await db
		.select({ id: careFact.id, kind: careFact.kind, title: careDocument.title })
		.from(careFact)
		.innerJoin(careDocument, eq(careDocument.id, careFact.documentId))
		.where(and(eq(careFact.circleId, access.circleId), eq(careFact.verification, 'auto')));
	for (const fact of facts)
		if (
			fact.kind === 'allergy' ||
			(fact.kind === 'medication' &&
				plan.verifyMedicinesFrom.some((prefix) => fact.title.startsWith(prefix)))
		)
			await reviewFact(db, access, { decision: 'verify', factId: fact.id });

	// "Taking today?": some confirmed taking, one stopped, the rest left for the family to answer.
	const medicines = await db
		.select({ id: careMedication.id, generic: careMedication.genericName })
		.from(careMedication)
		.where(eq(careMedication.circleId, access.circleId));
	for (const medicine of medicines) {
		const status = plan.taking.includes(medicine.generic)
			? 'taking'
			: medicine.generic === plan.stopped
				? 'stopped'
				: null;
		if (status) await setMedicationStatus(db, access, { medicationId: medicine.id, status });
	}

	const tests = await db
		.selectDistinct({ test: careLabResult.normalisedTest })
		.from(careLabResult)
		.where(eq(careLabResult.circleId, access.circleId));
	await db
		.update(carePatient)
		.set({ pinnedTests: plan.pinned.filter((test) => tests.some((row) => row.test === test)) })
		.where(eq(carePatient.circleId, access.circleId));

	if (plan.voiceNote)
		await saveVoiceNote(
			db,
			{ circleId: access.circleId, userId: plan.voiceNote.userId },
			{
				transcript: plan.voiceNote.transcript,
				language: 'en',
				lastSeenNormal: new Date(Date.now() - 3 * 3600_000)
			}
		);

	// A revoked link first, then the active one (createShare also stores the brief snapshot).
	const old = await createShare(db, access, { scope: 'brief', expiry: '24h', label: 'Old link' });
	await revokeShare(db, access, old.share.id);
	const { share, token } = await createShare(db, access, {
		scope: 'brief_and_documents',
		expiry: '7d',
		label: plan.shareLabel
	});
	// Seed only: a known PIN instead of the random one, so the demo can be presented.
	await db
		.update(careShare)
		.set({ pinHash: await hashPin(plan.pin) })
		.where(eq(careShare.id, share.id));
	for (const event of ['opened', 'pin_failed', 'opened', 'source_viewed'] as const)
		await logShareAccess(db, share, event, clinicianMeta);
	const { who, time, label } = await shareAlertParts(db, share);
	await db.insert(careAlert).values({
		circleId: access.circleId,
		kind: 'share_opened',
		channel: 'in_app',
		status: 'unread',
		message: `${who} CareThread brief was opened at ${time}${label}.`
	});
	// Logs note_added and stores an in-app alert (seed.ts turns the message channels off).
	await addNoteBack(
		db,
		share,
		{ text: plan.noteBack, authorLabel: 'Doctor (synthetic)' },
		null,
		clinicianMeta
	);

	const card = await saveCard(db, access, [...cardFields]);
	await db.insert(careAlert).values({
		circleId: access.circleId,
		kind: 'emergency_card_viewed',
		channel: 'in_app',
		status: 'read',
		message: `${who} CareThread emergency card was viewed at ${time} IST.`
	});

	// Paper versus app for both tasks: finished runs over the last week.
	const runs = [
		['build_brief', 'paper', 6, 14 * 60, 3, 6, 4],
		['build_brief', 'app', 5, 3 * 60, 6, 1, 2],
		['find_five_facts', 'paper', 4, 11 * 60, 4, 5, 4],
		['find_five_facts', 'app', 3, 2 * 60, 5, 0, 1]
	] as const;
	for (const [task, mode, daysAgo, seconds, factsFound, questionsAsked, effortRating] of runs) {
		const startedAt = new Date(Date.now() - daysAgo * 86_400_000);
		const run = await startTask(db, access, { task, mode }, startedAt);
		await stopTask(
			db,
			access,
			{ metricId: run.id, factsFound, questionsAsked, effortRating, notes: '' },
			new Date(startedAt.getTime() + seconds * 1000)
		);
	}
	return { shareToken: token, cardToken: card.token };
}

export async function seedDemoCircle({ skip = [] as string[], resetDemo = false } = {}) {
	if (getDocumentIntelligenceProvider().name !== 'unavailable' || !isDemoMode())
		throw new Error('The seed runs only in demo fallback (no AI provider, DEMO_MODE=true).');
	const unknown = skip.filter((key) => !allSyntheticRecords.some((record) => record.key === key));
	if (unknown.length) throw new Error(`Unknown --skip key: ${unknown.join(', ')}`);

	const db = getDb();
	try {
		const reset = resetDemo ? await resetDemoCircles(db) : null;
		const priya = await ensureUser(PRIYA_PHONE, 'Priya');
		// Idempotent without --reset-demo: an existing demo family is left exactly as it is.
		if (!resetDemo && (await getActiveMembership(db, priya.id)))
			return 'The demo family already exists; nothing changed. Run `npm run db:seed -- --reset-demo` to recreate it.';
		const karthik = await ensureUser(KARTHIK_PHONE, 'Karthik');
		const lakshmi = await ensureUser(LAKSHMI_PHONE, 'Lakshmi');
		const anitha = await ensureUser(ANITHA_PHONE, 'Anitha');

		// Circle 1: S. Raman. Priya is his lawful guardian (guardian declaration).
		const raman = await createCircleWithPatient(db, priya.id, {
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
		await recordGuardianConsent(db, { circleId: raman.id, userId: priya.id, relation: 'Daughter' });
		await db.insert(careCircleMember).values(
			[karthik, lakshmi, anitha].map((member) => ({
				circleId: raman.id,
				userId: member.id,
				role: 'contributor' as const,
				status: 'active' as const
			}))
		);

		// Circle 2: R. Lakshmi, who confirms consent herself with the patient OTP (the demo code).
		const lakshmiCircle = await createCircleWithPatient(
			db,
			priya.id,
			{
				circleName: 'Lakshmi family (synthetic)',
				displayName: LAKSHMI.displayName,
				dateOfBirth: LAKSHMI.dateOfBirth,
				sex: LAKSHMI.sex,
				preferredLanguage: LAKSHMI.preferredLanguage,
				bloodGroup: LAKSHMI.bloodGroup,
				contactName: 'Karthik',
				contactRelation: 'Son',
				contactPhone: KARTHIK_PHONE
			},
			undefined,
			{ another: true }
		);
		const otp = await startPatientOtp(db, {
			circleId: lakshmiCircle.id,
			userId: priya.id,
			phone: LAKSHMI_PHONE
		});
		await completePatientOtp(db, {
			circleId: lakshmiCircle.id,
			userId: priya.id,
			phone: LAKSHMI_PHONE,
			code: DEMO_OTP,
			cookie: otp.cookie
		});
		await db.insert(careCircleMember).values({
			circleId: lakshmiCircle.id,
			userId: karthik.id,
			role: 'contributor',
			status: 'active'
		});
		// Meena has not signed in yet: the members page shows a pending invite.
		await inviteMember(db, { circleId: lakshmiCircle.id, invitedBy: priya.id, phone: MEENA_PHONE });

		const ramanAccess = { userId: priya.id, circleId: raman.id, role: 'owner' as const };
		const lakshmiAccess = { userId: priya.id, circleId: lakshmiCircle.id, role: 'owner' as const };
		const ramanDocs = await ingest(db, ramanAccess, syntheticRecords, skip);
		const lakshmiDocs = await ingest(db, lakshmiAccess, lakshmiRecords, skip);

		const ramanLinks = await seedActivity(db, ramanAccess, {
			verifyMedicinesFrom: ['hospital-a-discharge-summary', 'neurologist-c-'],
			// Metformin and glimepiride stay unanswered (the e2e demo path ticks one per screen size).
			taking: ['clopidogrel', 'atorvastatin'],
			stopped: 'telmisartan',
			pinned: ['HbA1c', 'LDL cholesterol', 'Creatinine'],
			shareLabel: 'Dr. K, Hospital E (synthetic)',
			pin: DEMO_SHARE_PINS.raman,
			noteBack:
				'Reviewed the brief before the visit. Please bring the original discharge summary next time.',
			voiceNote: {
				userId: anitha.id,
				transcript:
					'Appa was tired after lunch and slept early. Walked to the gate with his stick in the evening. No fall today.'
			}
		});
		const lakshmiLinks = await seedActivity(db, lakshmiAccess, {
			verifyMedicinesFrom: ['lakshmi-ortho-g-day-care-summary', 'lakshmi-endocrinologist-e-'],
			taking: ['metformin', 'levothyroxine', 'vildagliptin'],
			stopped: 'cefuroxime',
			pinned: ['HbA1c', 'TSH', 'Creatinine'],
			shareLabel: 'Endocrinologist E review (synthetic)',
			pin: DEMO_SHARE_PINS.lakshmi,
			noteBack: 'Seen the brief. Please bring the latest thyroid report to the next review.'
		});

		const appUrl = getServerEnv().PUBLIC_APP_URL.replace(/\/$/, '');
		return [
			reset
				? `Reset: removed ${reset.circles} demo circle(s) and ${reset.objects} stored object(s).`
				: null,
			`Seeded the two-patient demo family: ${ramanDocs} documents for ${PATIENT.displayName}, ${lakshmiDocs} for ${LAKSHMI.displayName}.`,
			'',
			`Sign in at ${appUrl}/sign-in with the phone number and code ${DEMO_OTP} (DEMO_MODE only):`,
			`  Priya    ${PRIYA_PHONE}  owner: ${PATIENT.displayName}, ${LAKSHMI.displayName}`,
			`  Karthik  ${KARTHIK_PHONE}  contributor: ${PATIENT.displayName}, ${LAKSHMI.displayName}`,
			`  Lakshmi  ${LAKSHMI_PHONE}  contributor: ${PATIENT.displayName}`,
			`  Anitha   ${ANITHA_PHONE}  contributor: ${PATIENT.displayName}`,
			`  Meena    ${MEENA_PHONE}  invited to ${LAKSHMI.displayName} (joins on first sign-in)`,
			'',
			`${PATIENT.displayName}: share ${appUrl}/s/${ramanLinks.shareToken}  PIN ${DEMO_SHARE_PINS.raman}  (expires in 7 days)`,
			`${PATIENT.displayName}: emergency card ${appUrl}/e/${ramanLinks.cardToken}`,
			`${LAKSHMI.displayName}: share ${appUrl}/s/${lakshmiLinks.shareToken}  PIN ${DEMO_SHARE_PINS.lakshmi}  (expires in 7 days)`,
			`${LAKSHMI.displayName}: emergency card ${appUrl}/e/${lakshmiLinks.cardToken}`
		]
			.filter((line) => line !== null)
			.join('\n');
	} finally {
		await closeDb(db);
	}
}
