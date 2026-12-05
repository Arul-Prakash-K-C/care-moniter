import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { carePatient } from '$lib/server/db/schema/care';
import { BRIEF_NOTICE, type EmergencyBrief } from '$lib/types/care';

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

/**
 * Pure and deterministic: reads stored rows, returns the brief (MASTER_PROMPT section 8).
 * Foundation stub: header and allergy status only, other sections empty; the brief agent
 * implements the rest. Callers must have checked access (requireCircleAccess or a valid share).
 */
export async function buildEmergencyBrief(db: Database, circleId: string): Promise<EmergencyBrief> {
	const [patient] = await db
		.select()
		.from(carePatient)
		.where(eq(carePatient.circleId, circleId))
		.limit(1);
	return {
		header: {
			name: patient?.displayName ?? '',
			age: ageFrom(patient?.dateOfBirth ?? null),
			sex: patient?.sex ?? null,
			preferredLanguage: patient?.preferredLanguage ?? null,
			emergencyContacts: patient?.emergencyContacts ?? [],
			generatedAt: new Date().toISOString(),
			notice: BRIEF_NOTICE
		},
		allergies: {
			status: patient?.noKnownAllergiesConfirmedAt ? 'none_confirmed' : 'none_recorded',
			confirmedAt: patient?.noKnownAllergiesConfirmedAt?.toISOString() ?? null,
			lines: []
		},
		bloodThinning: [],
		conditions: [],
		otherMedicines: [],
		recentAdmissions: [],
		latestResults: [],
		baseline: [],
		tonight: { lastSeenNormalAt: null, lines: [] },
		gaps: []
	};
}
