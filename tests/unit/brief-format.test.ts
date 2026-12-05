import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTimeIst } from '$lib/server/care/brief/build-brief';
import { pdfSafe } from '$lib/server/care/brief/brief-pdf';
import { parseIstLocal, toIstLocal } from '$lib/server/care/voice-notes';

describe('brief formatting', () => {
	it('formats dates without depending on the server locale', () => {
		expect(formatDate('2025-03-04')).toBe('4 Mar 2025');
		expect(formatDate(null)).toBeNull();
		expect(formatDateTimeIst(new Date('2026-12-05T17:40:00Z'))).toBe('5 Dec 2026, 23:10');
	});

	it('reads datetime-local values as India time and back', () => {
		expect(parseIstLocal('2026-12-05T18:30')?.toISOString()).toBe('2026-12-05T13:00:00.000Z');
		expect(parseIstLocal('2026-12-05 18:30')).toBeNull();
		expect(toIstLocal(new Date('2026-12-05T13:00:00Z'))).toBe('2026-12-05T18:30');
	});

	it('keeps Latin text for the PDF and marks other scripts instead of failing', () => {
		expect(pdfSafe('Clopidogrel 75 mg – OD')).toBe('Clopidogrel 75 mg – OD');
		expect(pdfSafe('Note: மாலை முதல் குழப்பம். Ate rice')).toBe(
			'Note: [non-Latin text, see the app]. Ate rice'
		);
		expect(pdfSafe('line one\nline two')).toBe('line one line two');
	});
});

describe('brief PDFs', () => {
	it('renders the fixture brief on one A4 page with the demo watermark, QR and Tamil text', async () => {
		const { readFile } = await import('node:fs/promises');
		const { PDFDocument } = await import('pdf-lib');
		const { renderBriefPdf, renderWalletCardPdf } =
			await import('$lib/server/care/brief/brief-pdf');
		const brief = JSON.parse(
			await readFile(
				new URL('../fixtures/brief/emergency-brief.snap.json', import.meta.url),
				'utf8'
			)
		);
		brief.tonight.lines.push({ text: 'மாலை முதல் குழப்பம்', verification: 'verified' });
		const bytes = await renderBriefPdf(brief, {
			qrUrl: 'http://localhost/s/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
			demo: true
		});
		expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);

		const card = await renderWalletCardPdf(
			{
				generatedAt: brief.header.generatedAt,
				notice: brief.header.notice,
				name: brief.header.name,
				allergies: brief.allergies,
				bloodThinning: brief.bloodThinning
			},
			'http://localhost/e/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
			{ demo: true }
		);
		expect((await PDFDocument.load(card)).getPageCount()).toBe(1);
	});
});
