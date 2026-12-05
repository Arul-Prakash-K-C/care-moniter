import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careCondition,
	careDocument,
	careEncounter,
	careFact,
	careLabResult,
	careMedication,
	carePatient,
	careProvider,
	careVoiceNote
} from '$lib/server/db/schema/care';

// Synthetic records for the emergency brief snapshot. Fixed ids keep the snapshot stable.
export const BRIEF_NOW = new Date('2026-12-05T18:00:00Z');

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const ids = {
	hospitalA: id(1),
	clinicB: id(2),
	neuroC: id(3),
	labD: id(4),
	discharge: id(11),
	rxNeuro: id(12),
	rxGp: id(13),
	labReport: id(14),
	oldLab: id(15),
	fAllergy: id(21),
	fHypertension: id(22),
	fDiabetes: id(23),
	fClopidogrel: id(24),
	fMetformin: id(25),
	fAtorvastatin: id(26),
	fHba1c: id(27),
	fCreatinine: id(28),
	fAdmission: id(29),
	fUnreadable: id(30),
	fAsthma: id(31),
	fOldHba1c: id(32)
};

export async function seedBriefFixture(db: Database, circleId: string) {
	await db
		.update(carePatient)
		.set({
			displayName: 'S. Raman (synthetic)',
			dateOfBirth: '1952-04-10',
			sex: 'male',
			preferredLanguage: 'ta',
			bloodGroup: 'B+',
			baselineFunctionText: 'Walks with a stick, talks clearly, knows family members.',
			devicesText: 'Hearing aid (left ear).',
			emergencyContacts: [
				{ name: 'Priya (synthetic)', relation: 'daughter', phone: '+919000000001' }
			],
			pinnedTests: ['creatinine']
		})
		.where(eq(carePatient.circleId, circleId));

	await db.insert(careProvider).values([
		{ id: ids.hospitalA, circleId, name: 'Hospital A', kind: 'hospital' },
		{ id: ids.clinicB, circleId, name: 'GP Clinic B', kind: 'clinic' },
		{ id: ids.neuroC, circleId, name: 'Neurologist C', kind: 'clinic' },
		{ id: ids.labD, circleId, name: 'Lab D', kind: 'lab' }
	]);

	const doc = (
		docId: string,
		providerId: string,
		documentType: (typeof careDocument.$inferInsert)['documentType'],
		documentDate: string,
		title: string
	) => ({
		id: docId,
		circleId,
		providerId,
		documentType,
		documentDate,
		title,
		source: 'caregiver_upload' as const,
		pageCount: 2,
		status: 'ready' as const
	});
	await db
		.insert(careDocument)
		.values([
			doc(ids.discharge, ids.hospitalA, 'discharge_summary', '2025-03-14', 'Hospital A discharge'),
			doc(ids.rxNeuro, ids.neuroC, 'prescription', '2025-06-12', 'Neurologist C prescription'),
			doc(ids.rxGp, ids.clinicB, 'prescription', '2026-08-14', 'GP Clinic B prescription'),
			doc(ids.labReport, ids.labD, 'lab_report', '2026-09-02', 'Lab D report'),
			doc(ids.oldLab, ids.labD, 'lab_report', '2025-01-10', 'Lab D report (old)')
		]);

	const fact = (
		factId: string,
		documentId: string,
		kind: (typeof careFact.$inferInsert)['kind'],
		value: Record<string, unknown>,
		verification: (typeof careFact.$inferInsert)['verification'] = 'auto',
		pageNo = 1
	) => ({
		id: factId,
		circleId,
		documentId,
		pageNo,
		kind,
		value,
		sourceQuote: 'synthetic',
		confidence: 0.9,
		verification
	});
	await db.insert(careFact).values([
		fact(
			ids.fAllergy,
			ids.discharge,
			'allergy',
			{ substance_as_written: 'Penicillin', reaction_as_written: 'rash' },
			'verified'
		),
		fact(ids.fHypertension, ids.discharge, 'condition', { text_as_written: 'Hypertension' }),
		fact(
			ids.fDiabetes,
			ids.rxNeuro,
			'condition',
			{ text_as_written: 'Type 2 diabetes' },
			'verified'
		),
		fact(ids.fClopidogrel, ids.rxNeuro, 'medication', { name_as_written: 'Tab. Clopidogrel' }),
		fact(ids.fMetformin, ids.rxGp, 'medication', { name_as_written: 'Tab. Glycomet' }, 'corrected'),
		fact(ids.fAtorvastatin, ids.rxGp, 'medication', { name_as_written: 'Tab. Atorva' }),
		fact(ids.fHba1c, ids.labReport, 'lab_result', { test_as_written: 'HbA1c', value: '8.2' }),
		fact(
			ids.fCreatinine,
			ids.labReport,
			'lab_result',
			{ test_as_written: 'S. Creatinine', value: '1.1' },
			'verified'
		),
		fact(ids.fAdmission, ids.discharge, 'admission', {
			admit_date: '2025-03-10',
			discharge_date: '2025-03-14',
			reason_as_written: 'Giddiness, fall at home'
		}),
		fact(ids.fUnreadable, ids.rxGp, 'unreadable', { unreadable: true }, 'auto', 2),
		fact(ids.fAsthma, ids.discharge, 'condition', { text_as_written: 'Asthma' }, 'rejected'),
		fact(ids.fOldHba1c, ids.oldLab, 'lab_result', { test_as_written: 'HbA1c', value: '7.5' })
	]);

	await db.insert(careAllergy).values({
		circleId,
		substance: 'Penicillin',
		reaction: 'rash',
		recordedBy: 'document',
		factIds: [ids.fAllergy],
		verification: 'verified'
	});
	await db.insert(careCondition).values([
		{
			circleId,
			text: 'Hypertension',
			firstDocumentedDate: '2025-03-14',
			lastDocumentedDate: '2025-03-14',
			factIds: [ids.fHypertension]
		},
		{
			circleId,
			text: 'Type 2 diabetes',
			firstDocumentedDate: '2025-06-12',
			lastDocumentedDate: '2025-06-12',
			factIds: [ids.fDiabetes],
			verification: 'verified'
		},
		{
			circleId,
			text: 'Asthma',
			firstDocumentedDate: '2025-03-14',
			factIds: [ids.fAsthma]
		}
	]);
	await db.insert(careMedication).values([
		{
			circleId,
			genericName: 'clopidogrel',
			displayName: 'Clopidogrel',
			strength: '75 mg',
			frequency: 'OD',
			prescriberProviderId: ids.neuroC,
			firstSeenDate: '2025-06-12',
			lastSeenDate: '2025-06-12',
			status: 'unconfirmed',
			isBloodThinning: true,
			factIds: [ids.fClopidogrel]
		},
		{
			circleId,
			genericName: 'metformin',
			displayName: 'Glycomet',
			strength: '500 mg',
			frequency: 'BD',
			prescriberProviderId: ids.clinicB,
			lastSeenDate: '2026-08-14',
			status: 'taking',
			factIds: [ids.fMetformin]
		},
		{
			circleId,
			genericName: 'atorvastatin',
			displayName: 'Atorvastatin',
			strength: '10 mg',
			frequency: 'HS',
			prescriberProviderId: ids.clinicB,
			lastSeenDate: '2026-08-14',
			status: 'unconfirmed',
			factIds: [ids.fAtorvastatin]
		},
		{
			circleId,
			genericName: 'aspirin',
			displayName: 'Aspirin',
			strength: '75 mg',
			status: 'stopped',
			isBloodThinning: true
		}
	]);
	await db.insert(careLabResult).values([
		{
			circleId,
			testName: 'HbA1c',
			normalisedTest: 'hba1c',
			value: '8.2',
			unit: '%',
			referenceRangeText: '4.0-5.6',
			flagAsPrinted: 'H',
			sampleDate: '2026-09-02',
			factId: ids.fHba1c
		},
		{
			circleId,
			testName: 'S. Creatinine',
			normalisedTest: 'creatinine',
			value: '1.1',
			unit: 'mg/dL',
			sampleDate: '2026-09-02',
			factId: ids.fCreatinine
		},
		{
			circleId,
			testName: 'HbA1c',
			normalisedTest: 'hba1c',
			value: '7.5',
			unit: '%',
			sampleDate: '2025-01-10',
			factId: ids.fOldHba1c
		}
	]);
	await db.insert(careEncounter).values([
		{
			circleId,
			providerId: ids.hospitalA,
			kind: 'admission',
			startDate: '2025-03-10',
			endDate: '2025-03-14',
			documentIds: [ids.discharge],
			completeness: { diagnosis: true, medication: true, advice: true, follow_up: false }
		},
		{
			circleId,
			providerId: ids.neuroC,
			kind: 'visit',
			startDate: '2025-06-12',
			documentIds: [ids.rxNeuro],
			completeness: { diagnosis: true, medication: true, advice: true, follow_up: true }
		}
	]);
	await db.insert(careVoiceNote).values({
		circleId,
		language: 'en',
		transcript: 'Confused since evening, did not recognise me at dinner.',
		lastSeenNormalAt: new Date('2026-12-05T13:30:00Z'),
		createdAt: new Date('2026-12-05T17:30:00Z')
	});
}
