import { asc, eq } from 'drizzle-orm';
import { renderBriefPdf } from '$lib/server/care/brief/brief-pdf';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import { isDemoMode } from '$lib/server/config/env';
import { getConsentHistory } from '$lib/server/care/consent';
import type { Database } from '$lib/server/db';
import {
	careAllergy,
	careCircle,
	careCondition,
	careDocument,
	careDocumentPage,
	careEncounter,
	careFact,
	careLabResult,
	careMedication,
	carePatient,
	careProvider
} from '$lib/server/db/schema/care';
import { AppError } from '$lib/server/errors';
import { getObjectStorageProvider, storageBucket } from '$lib/server/integrations/storage';

// --- ZIP (store only, no compression) -------------------------------------------------------
// Originals are already-compressed PDFs and images, so deflate would gain little. Format:
// PKWARE APPNOTE 4.3.7, local headers + central directory + end record, UTF-8 names, no ZIP64.

const crcTable = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

/** CRC-32 (IEEE 802.3), as used by ZIP. */
export function crc32(data: Uint8Array) {
	let crc = 0xffffffff;
	for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Uint8Array };

/** Builds a store-only ZIP. shortcut: no ZIP64, so the archive must stay under 4 GB and 65,535 entries; add ZIP64 if circles grow that large. */
export function createZip(entries: ZipEntry[], date = new Date()) {
	const encoder = new TextEncoder();
	const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
	const dosDate =
		((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
	const locals: Uint8Array[] = [];
	const centrals: Uint8Array[] = [];
	let offset = 0;

	for (const entry of entries) {
		const name = encoder.encode(entry.name);
		const crc = crc32(entry.data);
		const size = entry.data.length;

		const local = new Uint8Array(30 + name.length);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true); // local file header signature
		lv.setUint16(4, 20, true); // version needed
		lv.setUint16(6, 0x0800, true); // flags: UTF-8 names
		lv.setUint16(8, 0, true); // method: stored
		lv.setUint16(10, dosTime, true);
		lv.setUint16(12, dosDate, true);
		lv.setUint32(14, crc, true);
		lv.setUint32(18, size, true); // compressed size
		lv.setUint32(22, size, true); // uncompressed size
		lv.setUint16(26, name.length, true);
		lv.setUint16(28, 0, true); // extra length
		local.set(name, 30);

		const central = new Uint8Array(46 + name.length);
		const cv = new DataView(central.buffer);
		cv.setUint32(0, 0x02014b50, true); // central directory signature
		cv.setUint16(4, 20, true); // version made by
		cv.setUint16(6, 20, true); // version needed
		cv.setUint16(8, 0x0800, true);
		cv.setUint16(10, 0, true);
		cv.setUint16(12, dosTime, true);
		cv.setUint16(14, dosDate, true);
		cv.setUint32(16, crc, true);
		cv.setUint32(20, size, true);
		cv.setUint32(24, size, true);
		cv.setUint16(28, name.length, true);
		// extra, comment, disk start, internal attrs, external attrs: all zero
		cv.setUint32(42, offset, true); // local header offset
		central.set(name, 46);

		locals.push(local, entry.data);
		centrals.push(central);
		offset += local.length + size;
	}

	const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
	const end = new Uint8Array(22);
	const ev = new DataView(end.buffer);
	ev.setUint32(0, 0x06054b50, true); // end of central directory signature
	ev.setUint16(8, entries.length, true);
	ev.setUint16(10, entries.length, true);
	ev.setUint32(12, centralSize, true);
	ev.setUint32(16, offset, true);

	const out = new Uint8Array(offset + centralSize + end.length);
	let at = 0;
	for (const part of [...locals, ...centrals, end]) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

// --- The export ------------------------------------------------------------------------------

const extensions: Record<string, string> = {
	'application/pdf': 'pdf',
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/**
 * Everything the circle holds, as a ZIP: originals (every stored page), the emergency brief as
 * PDF and the facts as JSON. Pages missing from storage are listed in facts.json under
 * `missingPages`; any other storage failure aborts the export (no silent gaps).
 * Callers must have checked `data.export` and recent verification.
 */
// shortcut: built in memory, fine for a family's records (tens of MB); stream to storage if exports grow past the function memory limit.
export async function buildCircleExport(db: Database, circleId: string, now = new Date()) {
	const [circle] = await db.select().from(careCircle).where(eq(careCircle.id, circleId));
	if (!circle) throw new AppError('NOT_FOUND', 'Circle not found.');
	const [patient] = await db.select().from(carePatient).where(eq(carePatient.circleId, circleId));
	const documents = await db
		.select()
		.from(careDocument)
		.where(eq(careDocument.circleId, circleId))
		.orderBy(asc(careDocument.documentDate), asc(careDocument.createdAt));
	const pages = await db
		.select()
		.from(careDocumentPage)
		.where(eq(careDocumentPage.circleId, circleId))
		.orderBy(asc(careDocumentPage.documentId), asc(careDocumentPage.pageNo));

	const storage = getObjectStorageProvider();
	const bucket = storageBucket();
	const entries: ZipEntry[] = [];
	const missingPages: { documentId: string; pageNo: number }[] = [];
	const folderOf = new Map(
		documents.map((doc, index) => [
			doc.id,
			`originals/${String(index + 1).padStart(3, '0')}-${doc.documentDate ?? 'undated'}-${doc.documentType}`
		])
	);
	for (const page of pages) {
		const result = await storage.download({ bucket, key: page.storageKey });
		if (!result.ok) {
			if (result.code === 'not_found') {
				missingPages.push({ documentId: page.documentId, pageNo: page.pageNo });
				continue;
			}
			throw new AppError('INTEGRATION_FAILURE', 'Export could not read a stored page.', {
				safeMessage:
					'We could not read your stored files right now, so the export stopped. Please try again.'
			});
		}
		const ext = extensions[page.mimeType] ?? 'bin';
		entries.push({
			name: `${folderOf.get(page.documentId) ?? 'originals/unknown'}/page-${page.pageNo}.${ext}`,
			data: result.value.body
		});
	}

	const brief = await buildEmergencyBrief(db, circleId);
	entries.push({ name: 'brief.pdf', data: await renderBriefPdf(brief, { demo: isDemoMode() }) });

	const facts = {
		exportedAt: now.toISOString(),
		notice: 'Exported from CareThread. What the records say, with sources. Not a clinical record.',
		circle: { id: circle.id, name: circle.name, createdAt: circle.createdAt },
		patient: patient ?? null,
		consent: await getConsentHistory(db, circleId),
		providers: await db.select().from(careProvider).where(eq(careProvider.circleId, circleId)),
		documents: documents.map((doc) => ({
			...doc,
			folder: folderOf.get(doc.id),
			pages: pages
				.filter((page) => page.documentId === doc.id)
				.map(({ pageNo, mimeType, byteSize, sha256 }) => ({ pageNo, mimeType, byteSize, sha256 }))
		})),
		facts: await db.select().from(careFact).where(eq(careFact.circleId, circleId)),
		medications: await db
			.select()
			.from(careMedication)
			.where(eq(careMedication.circleId, circleId)),
		conditions: await db.select().from(careCondition).where(eq(careCondition.circleId, circleId)),
		allergies: await db.select().from(careAllergy).where(eq(careAllergy.circleId, circleId)),
		labResults: await db.select().from(careLabResult).where(eq(careLabResult.circleId, circleId)),
		encounters: await db.select().from(careEncounter).where(eq(careEncounter.circleId, circleId)),
		brief,
		missingPages
	};
	entries.push({
		name: 'facts.json',
		data: new TextEncoder().encode(JSON.stringify(facts, null, 2))
	});
	return {
		zip: createZip(entries, now),
		pageCount: pages.length - missingPages.length,
		missing: missingPages.length
	};
}
