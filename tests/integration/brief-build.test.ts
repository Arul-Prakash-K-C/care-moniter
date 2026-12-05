import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import type { Database } from '$lib/server/db';
import { careAllergy, careLabResult, carePatient, careVoiceNote } from '$lib/server/db/schema/care';
import { emergencyBrief } from '$lib/types/care';
import { createTestDb } from '../helpers/db';
import { createCircle, createUser } from '../helpers/factories';
import { BRIEF_NOW, ids, seedBriefFixture } from '../fixtures/brief/seed';

let db: Database;
let circleId: string;
let ownerId: string;

beforeAll(async () => {
	db = await createTestDb();
	ownerId = (await createUser(db)).id;
	circleId = (await createCircle(db, ownerId)).circle.id;
	await seedBriefFixture(db, circleId);
});

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe('buildEmergencyBrief', () => {
	it('matches the snapshot built from the synthetic fixtures', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(emergencyBrief.parse(brief)).toEqual(brief);
		await expect(JSON.stringify(brief, null, '\t') + '\n').toMatchFileSnapshot(
			'../fixtures/brief/emergency-brief.snap.json'
		);
	});

	it('is deterministic for the same rows and time', async () => {
		const a = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		const b = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(a).toEqual(b);
	});

	it('marks a line verified only when the family confirmed or corrected the fact', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		const clopidogrel = brief.bloodThinning[0];
		expect(clopidogrel.text).toContain('Clopidogrel 75 mg, OD');
		expect(clopidogrel).toMatchObject({
			verification: 'auto',
			emphasis: 'alert',
			source: { documentId: ids.rxNeuro, pageNo: 1, factId: ids.fClopidogrel }
		});
		const metformin = brief.otherMedicines.find((l) => l.text.includes('Glycomet'));
		expect(metformin?.verification).toBe('verified'); // corrected counts as checked
		const atorva = brief.otherMedicines.find((l) => l.text.includes('Atorvastatin'));
		expect(atorva?.verification).toBe('auto');
		expect(brief.conditions.map((l) => [l.text.split('.')[0], l.verification])).toEqual([
			['Hypertension', 'auto'],
			['Type 2 diabetes', 'verified']
		]);
		expect(brief.allergies.lines[0].verification).toBe('verified');
	});

	it('leaves out rejected facts and stopped medicines, and lists taking before unconfirmed', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(texts(brief.conditions).join(' ')).not.toContain('Asthma');
		expect(texts(brief.bloodThinning).join(' ')).not.toContain('Aspirin');
		expect(texts(brief.otherMedicines)[0]).toContain('Taking (confirmed by family)');
		expect(texts(brief.otherMedicines)[1]).toContain('Not yet confirmed by family');
	});

	it('shows latest results within 12 months, pinned first, values as printed', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(texts(brief.latestResults)).toEqual([
			'S. Creatinine: 1.1 mg/dL. Sample 2 Sep 2026. Pinned by family.',
			'HbA1c: 8.2 %, reference range as printed 4.0-5.6, flag as printed H. Sample 2 Sep 2026.'
		]);
	});

	it('caps latest results at six', async () => {
		const extra = Array.from({ length: 7 }, (_, i) => ({
			circleId,
			testName: `Test ${i}`,
			normalisedTest: `test_${i}`,
			value: String(i),
			sampleDate: '2026-10-01'
		}));
		const rows = await db.insert(careLabResult).values(extra).returning();
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(brief.latestResults).toHaveLength(6);
		expect(brief.latestResults[0].text).toContain('Pinned by family');
		for (const row of rows) await db.delete(careLabResult).where(eq(careLabResult.id, row.id));
	});

	it('includes admissions from the last 24 months only, and lists gaps', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(texts(brief.recentAdmissions)).toEqual([
			'Hospital A: admitted 10 Mar 2025, discharged 14 Mar 2025. Reason as written: Giddiness, fall at home.'
		]);
		const later = await buildEmergencyBrief(db, circleId, new Date('2027-04-01T00:00:00Z'));
		expect(later.recentAdmissions).toEqual([]);
		expect(texts(brief.gaps)).toEqual([
			'Hospital A admission, Mar 2025: no follow-up advice found.',
			'Unreadable text: GP Clinic B prescription, page 2.'
		]);
	});

	it('shows tonight only when the family note is from the last 24 hours', async () => {
		const brief = await buildEmergencyBrief(db, circleId, BRIEF_NOW);
		expect(brief.tonight.lastSeenNormalAt).toBe('2026-12-05T13:30:00.000Z');
		expect(brief.tonight.lines[0]).toMatchObject({ verification: 'verified' });
		expect(brief.tonight.lines[0].text).toContain('5 Dec 2026, 23:00');
		const nextDay = await buildEmergencyBrief(db, circleId, new Date('2026-12-07T00:00:00Z'));
		expect(nextDay.tonight).toEqual({ lastSeenNormalAt: null, lines: [] });
	});
});

describe('allergy states', () => {
	let otherCircle: string;
	beforeAll(async () => {
		otherCircle = (await createCircle(db, ownerId)).circle.id;
	});

	it('says none recorded when nothing is recorded and nothing confirmed', async () => {
		const brief = await buildEmergencyBrief(db, otherCircle, BRIEF_NOW);
		expect(brief.allergies).toEqual({ status: 'none_recorded', confirmedAt: null, lines: [] });
	});

	it('says no known allergies only after the owner confirmed it', async () => {
		const confirmed = new Date('2026-11-20T10:00:00Z');
		await db
			.update(carePatient)
			.set({ noKnownAllergiesConfirmedAt: confirmed })
			.where(eq(carePatient.circleId, otherCircle));
		const brief = await buildEmergencyBrief(db, otherCircle, BRIEF_NOW);
		expect(brief.allergies).toEqual({
			status: 'none_confirmed',
			confirmedAt: confirmed.toISOString(),
			lines: []
		});
	});

	it('lists recorded allergies (unchecked ones as auto) even if no-known was confirmed earlier', async () => {
		await db.insert(careAllergy).values({
			circleId: otherCircle,
			substance: 'Sulfa drugs',
			recordedBy: 'document'
		});
		const brief = await buildEmergencyBrief(db, otherCircle, BRIEF_NOW);
		expect(brief.allergies.status).toBe('listed');
		expect(brief.allergies.lines).toEqual([{ text: 'Sulfa drugs', verification: 'auto' }]);
	});

	it('ignores old voice notes and empty sections for a new circle', async () => {
		await db.insert(careVoiceNote).values({
			circleId: otherCircle,
			transcript: 'Old note',
			createdAt: new Date('2026-11-01T10:00:00Z')
		});
		const brief = await buildEmergencyBrief(db, otherCircle, BRIEF_NOW);
		expect(brief.tonight.lines).toEqual([]);
		expect(brief.bloodThinning).toEqual([]);
		expect(brief.gaps).toEqual([]);
	});
});
