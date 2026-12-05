import type { CareDocumentType } from '$lib/types/care';

export type ParsedFilenameMetadata = {
	originalFilename: string;
	suggestedTitle: string;
	suggestedDocumentType: CareDocumentType;
	suggestedDate: string | null;
	suggestedTime: string | null;
};

/**
 * Convenience helper to extract non-authoritative candidate metadata from medical document filenames.
 * e.g. "Blood_Test_2026-08-25_10-30.pdf", "MRI_Report_25-08-2026.pdf", "Prescription_Cardiology_20260901.pdf"
 */
export function parseFilenameMetadata(filename: string): ParsedFilenameMetadata {
	const baseName = filename.replace(/\.[^/.]+$/, ''); // Strip extension
	let workingName = baseName;

	let suggestedDate: string | null = null;
	let suggestedTime: string | null = null;

	// 1. Try ISO Date YYYY-MM-DD or YYYY_MM_DD
	const isoDateMatch = workingName.match(
		/(?:^|[^0-9])(20\d{2})[-_](0[1-9]|1[0-2])[-_](0[1-9]|[12]\d|3[01])(?:$|[^0-9])/
	);
	if (isoDateMatch) {
		suggestedDate = `${isoDateMatch[1]}-${isoDateMatch[2]}-${isoDateMatch[3]}`;
		workingName = workingName
			.replace(`${isoDateMatch[1]}-${isoDateMatch[2]}-${isoDateMatch[3]}`, '')
			.replace(`${isoDateMatch[1]}_${isoDateMatch[2]}_${isoDateMatch[3]}`, '');
	}

	// 2. Try European/Indian Date DD-MM-YYYY or DD_MM_YYYY
	if (!suggestedDate) {
		const dmyMatch = workingName.match(
			/(?:^|[^0-9])(0[1-9]|[12]\d|3[01])[-_](0[1-9]|1[0-2])[-_](20\d{2})(?:$|[^0-9])/
		);
		if (dmyMatch) {
			suggestedDate = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
			workingName = workingName
				.replace(`${dmyMatch[1]}-${dmyMatch[2]}-${dmyMatch[3]}`, '')
				.replace(`${dmyMatch[1]}_${dmyMatch[2]}_${dmyMatch[3]}`, '');
		}
	}

	// 3. Try Compact Date YYYYMMDD
	if (!suggestedDate) {
		const compactMatch = workingName.match(
			/(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:$|[^0-9])/
		);
		if (compactMatch) {
			suggestedDate = `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
			workingName = workingName.replace(
				`${compactMatch[1]}${compactMatch[2]}${compactMatch[3]}`,
				''
			);
		}
	}

	// 4. Try Time HH-MM, HH:MM, HH_MM
	const timeMatch = workingName.match(/(?:^|[^0-9])([01]\d|2[0-3])[-:_]([0-5]\d)(?:$|[^0-9])/);
	if (timeMatch) {
		suggestedTime = `${timeMatch[1]}:${timeMatch[2]}`;
		workingName = workingName
			.replace(`${timeMatch[1]}-${timeMatch[2]}`, '')
			.replace(`${timeMatch[1]}:${timeMatch[2]}`, '')
			.replace(`${timeMatch[1]}_${timeMatch[2]}`, '');
	}

	// 5. Document Type Inference
	const lower = baseName.toLowerCase();
	let suggestedDocumentType: ParsedFilenameMetadata['suggestedDocumentType'] = 'other';

	if (
		lower.includes('blood') ||
		lower.includes('lab') ||
		lower.includes('pathology') ||
		lower.includes('cbc') ||
		lower.includes('lft') ||
		lower.includes('kft') ||
		lower.includes('biochemistry')
	) {
		suggestedDocumentType = 'lab_report';
	} else if (
		lower.includes('mri') ||
		lower.includes('xray') ||
		lower.includes('x-ray') ||
		lower.includes('ct') ||
		lower.includes('scan') ||
		lower.includes('ultrasound') ||
		lower.includes('usg') ||
		lower.includes('radiology') ||
		lower.includes('echo')
	) {
		suggestedDocumentType = 'imaging_report';
	} else if (
		lower.includes('prescription') ||
		lower.includes('rx') ||
		lower.includes('medication')
	) {
		suggestedDocumentType = 'prescription';
	} else if (
		lower.includes('discharge') ||
		lower.includes('summary') ||
		lower.includes('epicrisis') ||
		lower.includes('discharge_summary')
	) {
		suggestedDocumentType = 'discharge_summary';
	} else if (lower.includes('bill') || lower.includes('invoice') || lower.includes('receipt')) {
		suggestedDocumentType = 'bill';
	} else if (lower.includes('consult') || lower.includes('opd') || lower.includes('visit')) {
		suggestedDocumentType = 'consultation_note';
	}

	// Clean suggested title
	const cleanTitle = workingName.replaceAll(/[_-]+/g, ' ').replaceAll(/\s+/g, ' ').trim();

	return {
		originalFilename: filename,
		suggestedTitle: cleanTitle || baseName.replaceAll(/[_-]+/g, ' ').trim(),
		suggestedDocumentType,
		suggestedDate,
		suggestedTime
	};
}
