import { desc, eq } from 'drizzle-orm';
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
	careVoiceNote,
	type EncounterCompleteness
} from '$lib/server/db/schema/care';
import { BRIEF_NOTICE, type BriefLine, type EmergencyBrief } from '$lib/types/care';

/** Whole years between an ISO date of birth and `now`. */
export function ageFrom(dateOfBirth: string | null, now = new Date()) {
	if (!dateOfBirth) return null;
	const dob = new Date(`${dateOfBirth}T00:00:00Z`);
	let age = now.getUTCFullYear() - dob.getUTCFullYear();
	const beforeBirthday =
		now.getUTCMonth() < dob.getUTCMonth() ||
		(now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate());
	if (beforeBirthday) age -= 1;
	return age >= 0 ? age : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2025-03-14` → `14 Mar 2025`, independent of the server locale. */
export function formatDate(iso: string | null | undefined) {
	if (!iso) return null;
	const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
	return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** A timestamp as `5 Dec 2026, 23:10` in India time (the MVP serves one region). */
export function formatDateTimeIst(value: Date) {
	const ist = new Date(value.getTime() + 330 * 60_000);
	const date = formatDate(ist.toISOString());
	const time = ist.toISOString().slice(11, 16);
	return `${date}, ${time}`;
}

/** ISO date `months` before `now` (calendar months, UTC). */
function monthsBefore(now: Date, months: number) {
	const d = new Date(now);
	d.setUTCMonth(d.getUTCMonth() - months);
	return d.toISOString().slice(0, 10);
}

const VERIFIED = new Set(['verified', 'corrected']);
const TONIGHT_WINDOW_MS = 24 * 60 * 60 * 1000;

type Fact = {
	id: string;
	documentId: string;
	pageNo: number;
	kind: string;
	value: Record<string, unknown>;
	verification: string;
	documentDate: string | null;
	documentTitle: string;
	providerName: string | null;
};

function line(
	text: string,
	verified: boolean,
	fact?: Pick<Fact, 'id' | 'documentId' | 'pageNo'> | null,
	alert = false
): BriefLine {
	return {
		text,
		verification: verified ? 'verified' : 'auto',
		...(fact
			? { source: { documentId: fact.documentId, pageNo: fact.pageNo, factId: fact.id } }
			: {}),
		...(alert ? { emphasis: 'alert' as const } : {})
	};
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Pure and deterministic: reads stored rows, returns the brief (MASTER_PROMPT section 8). No AI
 * text. A line is `verified` only when a family member confirmed or corrected the underlying fact
 * (or wrote it themselves); everything else is `auto`. Rejected facts never appear.
 * Callers must have checked access (requireCircleAccess or a valid share).
 */
export async function buildEmergencyBrief(
	db: Database,
	circleId: string,
	now = new Date()
): Promise<EmergencyBrief> {
	const [patient] = await db
		.select()
		.from(carePatient)
		.where(eq(carePatient.circleId, circleId))
		.limit(1);

	// shortcut: reads every fact and row of the circle in a few queries; fine for an MVP circle
	// (hundreds of facts), add filtered queries if circles grow to thousands.
	const [factRows, medications, conditions, allergies, labs, encounters, providers, [note]] =
		await Promise.all([
			db
				.select({
					id: careFact.id,
					documentId: careFact.documentId,
					pageNo: careFact.pageNo,
					kind: careFact.kind,
					value: careFact.value,
					verification: careFact.verification,
					documentDate: careDocument.documentDate,
					documentTitle: careDocument.title,
					providerName: careProvider.name
				})
				.from(careFact)
				.innerJoin(careDocument, eq(careDocument.id, careFact.documentId))
				.leftJoin(careProvider, eq(careProvider.id, careDocument.providerId))
				.where(eq(careFact.circleId, circleId)),
			db.select().from(careMedication).where(eq(careMedication.circleId, circleId)),
			db.select().from(careCondition).where(eq(careCondition.circleId, circleId)),
			db.select().from(careAllergy).where(eq(careAllergy.circleId, circleId)),
			db.select().from(careLabResult).where(eq(careLabResult.circleId, circleId)),
			db.select().from(careEncounter).where(eq(careEncounter.circleId, circleId)),
			db
				.select({ id: careProvider.id, name: careProvider.name })
				.from(careProvider)
				.where(eq(careProvider.circleId, circleId)),
			db
				.select()
				.from(careVoiceNote)
				.where(eq(careVoiceNote.circleId, circleId))
				.orderBy(desc(careVoiceNote.createdAt), desc(careVoiceNote.id))
				.limit(1)
		]);

	const facts = new Map<string, Fact>(factRows.map((fact) => [fact.id, fact]));
	const providerName = new Map(providers.map((p) => [p.id, p.name]));

	/** All facts behind a row are rejected (a row with no known facts is kept). */
	const allRejected = (ids: string[]) => {
		const known = ids.map((id) => facts.get(id)).filter((fact) => fact !== undefined);
		return known.length > 0 && known.every((fact) => fact.verification === 'rejected');
	};
	/** The source fact: earliest or latest document date among the non-rejected facts. */
	const pickFact = (ids: string[], order: 'earliest' | 'latest') => {
		const candidates = ids
			.map((id) => facts.get(id))
			.filter((fact) => fact !== undefined && fact.verification !== 'rejected') as Fact[];
		candidates.sort((a, b) => {
			const da = a.documentDate ?? '';
			const dbb = b.documentDate ?? '';
			if (da !== dbb)
				return order === 'earliest' ? byText(da || '9999', dbb || '9999') : byText(dbb, da);
			return a.pageNo - b.pageNo || byText(a.id, b.id);
		});
		return candidates[0] ?? null;
	};
	const isVerified = (fact: Fact | null, rowVerification?: string) =>
		VERIFIED.has(rowVerification ?? '') || (fact ? VERIFIED.has(fact.verification) : false);

	// 2. Allergies
	const allergyLines = allergies
		.filter((a) => a.verification !== 'rejected' && !allRejected(a.factIds))
		.sort(
			(a, b) => byText(a.substance.toLowerCase(), b.substance.toLowerCase()) || byText(a.id, b.id)
		)
		.map((a) => {
			const fact = pickFact(a.factIds, 'latest');
			const parts = [a.substance];
			if (a.reaction) parts.push(`reaction: ${a.reaction}`);
			const text = parts.join(', ') + (a.recordedBy === 'caregiver' ? ' (added by family)' : '');
			return line(text, isVerified(fact, a.verification), fact);
		});
	const confirmedAt = patient?.noKnownAllergiesConfirmedAt ?? null;

	// 3 and 5. Medicines (stopped medicines are left out; never auto-stopped)
	const current = medications.filter(
		(m) => (m.status === 'taking' || m.status === 'unconfirmed') && !allRejected(m.factIds)
	);
	const medicineLine = (m: (typeof medications)[number]) => {
		const fact = pickFact(m.factIds, 'latest');
		const name =
			m.genericName && !m.displayName.toLowerCase().includes(m.genericName.toLowerCase())
				? `${m.displayName} (${m.genericName})`
				: m.displayName;
		const dosing = [m.strength, m.dose, m.frequency, m.route].filter(Boolean).join(', ');
		const prescriber = m.prescriberProviderId ? providerName.get(m.prescriberProviderId) : null;
		const listed = formatDate(m.lastSeenDate);
		const sentences = [dosing ? `${name} ${dosing}` : name];
		if (prescriber || listed)
			sentences.push(
				[prescriber && `Prescribed by ${prescriber}`, listed && `last listed ${listed}`]
					.filter(Boolean)
					.join(', ')
			);
		sentences.push(
			m.status === 'taking' ? 'Taking (confirmed by family)' : 'Not yet confirmed by family'
		);
		return line(`${sentences.join('. ')}.`, isVerified(fact), fact, m.isBloodThinning);
	};
	const byMedicineName = (a: (typeof medications)[number], b: (typeof medications)[number]) =>
		byText(a.displayName.toLowerCase(), b.displayName.toLowerCase()) || byText(a.id, b.id);
	const bloodThinning = current
		.filter((m) => m.isBloodThinning)
		.sort(byMedicineName)
		.map(medicineLine);
	const otherMedicines = current
		.filter((m) => !m.isBloodThinning)
		.sort((a, b) => (a.status === b.status ? byMedicineName(a, b) : a.status === 'taking' ? -1 : 1))
		.map(medicineLine);

	// 4. Conditions
	const conditionLines = conditions
		.filter((c) => c.verification !== 'rejected' && !allRejected(c.factIds))
		.sort(
			(a, b) =>
				byText(a.firstDocumentedDate ?? '9999', b.firstDocumentedDate ?? '9999') ||
				byText(a.text.toLowerCase(), b.text.toLowerCase()) ||
				byText(a.id, b.id)
		)
		.map((c) => {
			const fact = pickFact(c.factIds, 'earliest');
			const first = formatDate(c.firstDocumentedDate);
			let text = c.text;
			if (first) text += `. First documented ${first}`;
			if (fact?.providerName)
				text += first ? ` (${fact.providerName})` : `. Recorded by ${fact.providerName}`;
			return line(`${text}.`, isVerified(fact, c.verification), fact);
		});

	// 6. Recent admissions: last 24 months
	const since24 = monthsBefore(now, 24);
	const admissionFactFor = (documentIds: string[]) => {
		const ids = factRows
			.filter((f) => f.kind === 'admission' && documentIds.includes(f.documentId))
			.map((f) => f.id);
		return pickFact(ids, 'earliest');
	};
	const admissions = encounters
		.filter((e) => e.kind === 'admission' && (e.endDate ?? e.startDate ?? '') >= since24)
		.sort((a, b) => byText(b.startDate ?? '', a.startDate ?? '') || byText(a.id, b.id));
	const admissionLines = admissions.map((e) => {
		const fact = admissionFactFor(e.documentIds);
		const where = (e.providerId && providerName.get(e.providerId)) || 'Provider not recorded';
		const parts = [
			e.startDate && `admitted ${formatDate(e.startDate)}`,
			e.endDate && `discharged ${formatDate(e.endDate)}`
		].filter(Boolean);
		let text = `${where}: ${parts.length ? parts.join(', ') : 'dates not recorded'}.`;
		const reason = fact?.value.reason_as_written;
		if (typeof reason === 'string' && reason) text += ` Reason as written: ${reason}.`;
		const result = line(text, isVerified(fact), fact);
		if (!fact && e.documentIds[0]) result.source = { documentId: e.documentIds[0], pageNo: 1 };
		return result;
	});

	// 7. Latest results: latest per normalised test within 12 months, pinned first, at most 6
	const since12 = monthsBefore(now, 12);
	const today = now.toISOString().slice(0, 10);
	const latestByTest = new Map<string, (typeof labs)[number]>();
	for (const lab of labs) {
		if (!lab.sampleDate || lab.sampleDate < since12 || lab.sampleDate > today) continue;
		const fact = lab.factId ? facts.get(lab.factId) : undefined;
		if (fact?.verification === 'rejected') continue;
		const seen = latestByTest.get(lab.normalisedTest);
		if (
			!seen ||
			lab.sampleDate > (seen.sampleDate ?? '') ||
			(lab.sampleDate === seen.sampleDate && lab.id < seen.id)
		)
			latestByTest.set(lab.normalisedTest, lab);
	}
	const pinned = patient?.pinnedTests ?? [];
	const results = [...latestByTest.values()]
		.sort((a, b) => {
			const pa = pinned.indexOf(a.normalisedTest);
			const pb = pinned.indexOf(b.normalisedTest);
			if (pa !== pb) return pa === -1 ? 1 : pb === -1 ? -1 : pa - pb;
			return (
				byText(b.sampleDate ?? '', a.sampleDate ?? '') || byText(a.normalisedTest, b.normalisedTest)
			);
		})
		.slice(0, 6)
		.map((lab) => {
			const fact = (lab.factId && facts.get(lab.factId)) || null;
			let text = `${lab.testName}: ${lab.value}${lab.unit ? ` ${lab.unit}` : ''}`;
			if (lab.referenceRangeText) text += `, reference range as printed ${lab.referenceRangeText}`;
			if (lab.flagAsPrinted) text += `, flag as printed ${lab.flagAsPrinted}`;
			text += `. Sample ${formatDate(lab.sampleDate)}.`;
			if (pinned.includes(lab.normalisedTest)) text += ' Pinned by family.';
			return line(text, isVerified(fact), fact);
		});

	// 8. Baseline function and devices: written by the family
	const baseline: BriefLine[] = [];
	if (patient?.baselineFunctionText?.trim())
		baseline.push(line(`Usual function: ${patient.baselineFunctionText.trim()}`, true));
	if (patient?.devicesText?.trim())
		baseline.push(line(`Devices: ${patient.devicesText.trim()}`, true));

	// 9. Tonight: the latest family note, only if saved in the last 24 hours
	const recentNote =
		note && now.getTime() - note.createdAt.getTime() <= TONIGHT_WINDOW_MS ? note : null;
	const tonightLines: BriefLine[] = [];
	if (recentNote?.transcript?.trim())
		tonightLines.push(
			line(
				`Family note, saved ${formatDateTimeIst(recentNote.createdAt)}: ${recentNote.transcript.trim()}`,
				true
			)
		);

	// 10. Gaps: missing parts of each encounter, then unreadable text
	const gapLabels: Record<keyof EncounterCompleteness, string> = {
		diagnosis: 'diagnosis',
		medication: 'medicine list',
		advice: 'advice',
		follow_up: 'follow-up advice'
	};
	const kindLabel = { admission: 'admission', visit: 'visit', test: 'test' } as const;
	const gaps: BriefLine[] = [];
	for (const e of [...encounters].sort(
		(a, b) => byText(b.startDate ?? '', a.startDate ?? '') || byText(a.id, b.id)
	)) {
		if (!e.completeness) continue;
		const missing = (Object.keys(gapLabels) as (keyof EncounterCompleteness)[]).filter(
			(key) => e.completeness?.[key] === false
		);
		if (!missing.length) continue;
		const where = (e.providerId && providerName.get(e.providerId)) || 'Provider not recorded';
		const when = e.startDate ? `, ${formatDate(e.startDate)?.split(' ').slice(1).join(' ')}` : '';
		const text = `${where} ${kindLabel[e.kind]}${when}: no ${missing.map((k) => gapLabels[k]).join(', ')} found.`;
		const gap = line(text, false);
		if (e.documentIds[0]) gap.source = { documentId: e.documentIds[0], pageNo: 1 };
		gaps.push(gap);
	}
	for (const fact of factRows
		.filter((f) => f.kind === 'unreadable' && f.verification !== 'rejected')
		.sort(
			(a, b) =>
				byText(a.documentTitle, b.documentTitle) ||
				byText(a.documentId, b.documentId) ||
				a.pageNo - b.pageNo ||
				byText(a.id, b.id)
		))
		gaps.push(line(`Unreadable text: ${fact.documentTitle}, page ${fact.pageNo}.`, false, fact));

	return {
		header: {
			name: patient?.displayName ?? '',
			age: ageFrom(patient?.dateOfBirth ?? null, now),
			sex: patient?.sex ?? null,
			preferredLanguage: patient?.preferredLanguage ?? null,
			emergencyContacts: patient?.emergencyContacts ?? [],
			generatedAt: now.toISOString(),
			notice: BRIEF_NOTICE
		},
		allergies: {
			status: allergyLines.length ? 'listed' : confirmedAt ? 'none_confirmed' : 'none_recorded',
			confirmedAt: allergyLines.length ? null : (confirmedAt?.toISOString() ?? null),
			lines: allergyLines
		},
		bloodThinning,
		conditions: conditionLines,
		otherMedicines,
		recentAdmissions: admissionLines,
		latestResults: results,
		baseline,
		tonight: {
			lastSeenNormalAt: recentNote?.lastSeenNormalAt?.toISOString() ?? null,
			lines: tonightLines
		},
		gaps
	};
}
