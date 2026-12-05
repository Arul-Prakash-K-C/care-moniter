import { z } from 'zod';

// Shared contracts between the pipeline, record views, brief and share areas. Browser-safe:
// zod only, no server imports. The database schema imports the enums from here.

export const careDocumentTypes = [
	'discharge_summary',
	'prescription',
	'lab_report',
	'consultation_note',
	'imaging_report',
	'bill',
	'other'
] as const;
export const careDocumentType = z.enum(careDocumentTypes);
export type CareDocumentType = z.infer<typeof careDocumentType>;

export const providerKinds = ['hospital', 'clinic', 'lab', 'pharmacy', 'other'] as const;
export const providerKind = z.enum(providerKinds);
export type ProviderKind = z.infer<typeof providerKind>;

/** `unreadable` marks text the extractor could not read; it is never guessed. */
export const factKinds = [
	'condition',
	'medication',
	'allergy',
	'lab_result',
	'admission',
	'procedure',
	'advice',
	'follow_up',
	'unreadable'
] as const;
export const factKind = z.enum(factKinds);
export type FactKind = z.infer<typeof factKind>;

const text = z.string().trim().max(500).nullish();
/** ISO date (YYYY-MM-DD) or null when the record gives none. */
const isoDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.nullish();

export const medicationValue = z.object({
	name_as_written: z.string().trim().min(1).max(200),
	strength: text,
	form: text,
	dose: text,
	frequency: text,
	duration: text,
	route: text,
	instructions: text
});
export const labResultValue = z.object({
	test_as_written: z.string().trim().min(1).max(200),
	value: z.string().trim().min(1).max(100),
	unit: text,
	reference_range_as_printed: text,
	flag_as_printed: text,
	sample_date: isoDate
});
export const conditionValue = z.object({ text_as_written: z.string().trim().min(1).max(500) });
export const allergyValue = z.object({
	substance_as_written: z.string().trim().min(1).max(200),
	reaction_as_written: text
});
export const admissionValue = z.object({
	admit_date: isoDate,
	discharge_date: isoDate,
	reason_as_written: text
});
export const procedureValue = z.object({
	text_as_written: z.string().trim().min(1).max(500),
	date: isoDate
});
export const adviceValue = z.object({ text: z.string().trim().min(1).max(1000) });
export const followUpValue = z.object({ text: z.string().trim().min(1).max(500), date: isoDate });
export const unreadableValue = z.object({ unreadable: z.literal(true) });

export const factValueSchemas = {
	condition: conditionValue,
	medication: medicationValue,
	allergy: allergyValue,
	lab_result: labResultValue,
	admission: admissionValue,
	procedure: procedureValue,
	advice: adviceValue,
	follow_up: followUpValue,
	unreadable: unreadableValue
} as const satisfies Record<FactKind, z.ZodType>;

export type MedicationValue = z.infer<typeof medicationValue>;
export type LabResultValue = z.infer<typeof labResultValue>;
export type ConditionValue = z.infer<typeof conditionValue>;
export type AllergyValue = z.infer<typeof allergyValue>;
export type AdmissionValue = z.infer<typeof admissionValue>;
export type ProcedureValue = z.infer<typeof procedureValue>;
export type AdviceValue = z.infer<typeof adviceValue>;
export type FollowUpValue = z.infer<typeof followUpValue>;
export type UnreadableValue = z.infer<typeof unreadableValue>;
export type FactValue = { [K in FactKind]: z.infer<(typeof factValueSchemas)[K]> };

const factBase = {
	/** 1-based page number within the document. */
	page: z.number().int().positive(),
	/** Verbatim text from the page, at most 200 characters. */
	sourceQuote: z.string().max(200),
	confidence: z.number().min(0).max(1)
};

export const extractedFact = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('condition'), value: conditionValue, ...factBase }),
	z.object({ kind: z.literal('medication'), value: medicationValue, ...factBase }),
	z.object({ kind: z.literal('allergy'), value: allergyValue, ...factBase }),
	z.object({ kind: z.literal('lab_result'), value: labResultValue, ...factBase }),
	z.object({ kind: z.literal('admission'), value: admissionValue, ...factBase }),
	z.object({ kind: z.literal('procedure'), value: procedureValue, ...factBase }),
	z.object({ kind: z.literal('advice'), value: adviceValue, ...factBase }),
	z.object({ kind: z.literal('follow_up'), value: followUpValue, ...factBase }),
	z.object({ kind: z.literal('unreadable'), value: unreadableValue, ...factBase })
]);
export type ExtractedFact = z.infer<typeof extractedFact>;

/** Document-level output of extraction (AI or pre-extracted demo facts). */
export const careExtraction = z.object({
	documentType: careDocumentType,
	documentDate: isoDate,
	providerName: z.string().trim().max(200).nullish(),
	providerKind: providerKind.nullish(),
	/** BCP-47-ish language of the page text, e.g. `en` or `ta`. */
	language: z.string().trim().max(16).nullish(),
	facts: z.array(extractedFact).max(500)
});
export type CareExtraction = z.infer<typeof careExtraction>;

/** Pre-extracted facts keyed by synthetic file name (scripts/seed-facts.json). */
export const seedFacts = z.record(z.string(), careExtraction);
export type SeedFacts = z.infer<typeof seedFacts>;

export const factRef = z.object({
	documentId: z.string().uuid(),
	pageNo: z.number().int().positive(),
	factId: z.string().uuid().optional()
});
export type FactRef = z.infer<typeof factRef>;

export const briefLine = z.object({
	text: z.string(),
	/** `verified` = a family member confirmed or corrected it; `auto` = from record, not yet checked. */
	verification: z.enum(['verified', 'auto']),
	source: factRef.optional(),
	emphasis: z.literal('alert').optional()
});
export type BriefLine = z.infer<typeof briefLine>;

export const emergencyContact = z.object({
	name: z.string().trim().min(1).max(100),
	relation: z.string().trim().max(60),
	phone: z.string().trim().max(20)
});
export type EmergencyContact = z.infer<typeof emergencyContact>;

export const BRIEF_NOTICE = 'Prepared by the family from their records. Not a clinical record.';

/** Emergency Visit Brief (MASTER_PROMPT section 8), frozen as jsonb in care_brief.snapshot. */
export const emergencyBrief = z.object({
	header: z.object({
		name: z.string(),
		age: z.number().int().nonnegative().nullable(),
		sex: z.string().nullable(),
		preferredLanguage: z.string().nullable(),
		emergencyContacts: z.array(emergencyContact),
		/** ISO timestamp. */
		generatedAt: z.string(),
		notice: z.string()
	}),
	allergies: z.object({
		/** `none_confirmed` only when the owner confirmed no known allergies. */
		status: z.enum(['listed', 'none_confirmed', 'none_recorded']),
		confirmedAt: z.string().nullable(),
		lines: z.array(briefLine)
	}),
	bloodThinning: z.array(briefLine),
	conditions: z.array(briefLine),
	otherMedicines: z.array(briefLine),
	recentAdmissions: z.array(briefLine),
	latestResults: z.array(briefLine),
	baseline: z.array(briefLine),
	tonight: z.object({ lastSeenNormalAt: z.string().nullable(), lines: z.array(briefLine) }),
	gaps: z.array(briefLine)
});
export type EmergencyBrief = z.infer<typeof emergencyBrief>;
