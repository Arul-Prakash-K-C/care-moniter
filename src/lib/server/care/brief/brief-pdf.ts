import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import type { BriefLine, EmergencyBrief } from '$lib/types/care';
import type { CardLine, CardSnapshot } from '../emergency-card';
import { formatDate, formatDateTimeIst } from './build-brief';

// One-page A4 brief and a fold-over wallet card, both from pdf-lib with a QR from `qrcode`.

const WATERMARK = 'SYNTHETIC – FOR DEMO';
const INK = rgb(0.09, 0.19, 0.18);
const MUTED = rgb(0.44, 0.51, 0.48);
const ALERT = rgb(0.83, 0.27, 0.18);
const BADGE = { verified: '[Family-verified]', auto: '[From record, not yet checked]' } as const;

/**
 * Standard PDF fonts only cover Latin text (WinAnsi). Runs of other scripts are replaced with a
 * marker so the PDF never fails and never shows wrong glyphs.
 */
// shortcut: Tamil text is replaced by a marker in PDFs; embed a Unicode font (needs @pdf-lib/fontkit) to print it.
export function pdfSafe(text: string) {
	const allowed =
		'\\x20-\\x7e\\xa0-\\xff\\u2013\\u2014\\u2018\\u2019\\u201c\\u201d\\u2022\\u2026\\u20ac';
	const run = new RegExp(`[^${allowed}]+(?:\\s+[^${allowed}]+)*`, 'g');
	return text.replace(/\s+/g, ' ').replace(run, '[non-Latin text, see the app]');
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
	const lines: string[] = [];
	let current = '';
	for (const word of pdfSafe(text).split(' ')) {
		const next = current ? `${current} ${word}` : word;
		if (font.widthOfTextAtSize(next, size) <= width) current = next;
		else {
			if (current) lines.push(current);
			current = word;
			// A single word wider than the column is cut to fit.
			while (font.widthOfTextAtSize(current, size) > width && current.length > 1) {
				let cut = current.length - 1;
				while (cut > 1 && font.widthOfTextAtSize(current.slice(0, cut), size) > width) cut--;
				lines.push(current.slice(0, cut));
				current = current.slice(cut);
			}
		}
	}
	if (current) lines.push(current);
	return lines;
}

/** Writes wrapped text top-down; returns false (and writes nothing) once space runs out. */
class Column {
	constructor(
		private page: PDFPage,
		private x: number,
		public y: number,
		private width: number,
		private bottom: number
	) {}

	write(text: string, font: PDFFont, size: number, color = INK, indent = 0) {
		const lines = wrap(text, font, size, this.width - indent);
		const height = lines.length * size * 1.3;
		if (this.y - height < this.bottom) return false;
		for (const line of lines) {
			this.y -= size * 1.3;
			this.page.drawText(line, { x: this.x + indent, y: this.y, size, font, color });
		}
		return true;
	}

	gap(points: number) {
		this.y -= points;
	}
}

async function qrPng(pdf: PDFDocument, url: string) {
	const png = await QRCode.toBuffer(url, { type: 'png', margin: 1, width: 360 });
	return pdf.embedPng(png);
}

function watermark(page: PDFPage, font: PDFFont, size: number) {
	const { width, height } = page.getSize();
	page.drawText(WATERMARK, {
		x: width * 0.12,
		y: height * 0.3,
		size,
		font,
		color: rgb(0.85, 0.85, 0.85),
		rotate: degrees(35),
		opacity: 0.5
	});
}

/**
 * The Emergency Visit Brief on one A4 page. `qrUrl` (a share link) adds a QR code; without it the
 * page says how to add one. Lines that do not fit end with a pointer to the linked brief.
 */
export async function renderBriefPdf(
	brief: EmergencyBrief,
	opts: { qrUrl?: string | null; demo: boolean }
) {
	const pdf = await PDFDocument.create();
	pdf.setTitle('Emergency Visit Brief');
	pdf.setCreator('CareThread');
	const page = pdf.addPage([595.28, 841.89]);
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	if (opts.demo) watermark(page, bold, 54);

	const margin = 40;
	const qrSize = 110;
	const top = 841.89 - margin;
	if (opts.qrUrl) {
		const image = await qrPng(pdf, opts.qrUrl);
		page.drawImage(image, {
			x: 595.28 - margin - qrSize,
			y: top - qrSize,
			width: qrSize,
			height: qrSize
		});
		page.drawText('Scan for the brief with sources', {
			x: 595.28 - margin - qrSize,
			y: top - qrSize - 10,
			size: 7,
			font,
			color: MUTED
		});
	}

	const head = new Column(
		page,
		margin,
		top,
		595.28 - margin * 2 - (opts.qrUrl ? qrSize + 12 : 0),
		0
	);
	const { header } = brief;
	head.write('Emergency Visit Brief', bold, 16);
	head.gap(2);
	head.write(header.name || 'Name not recorded', bold, 13);
	const facts = [
		header.age !== null && `Age ${header.age}`,
		header.sex && `Sex: ${header.sex}`,
		header.preferredLanguage && `Language: ${header.preferredLanguage}`
	].filter(Boolean);
	if (facts.length) head.write(facts.join('   '), font, 10);
	if (header.emergencyContacts.length)
		head.write(
			`Emergency contacts: ${header.emergencyContacts
				.map((c) => `${c.name} (${c.relation}) ${c.phone}`)
				.join('; ')}`,
			font,
			9
		);
	head.write(
		`Generated ${formatDateTimeIst(new Date(header.generatedAt))} IST. ${header.notice}`,
		font,
		8,
		MUTED
	);
	if (!opts.qrUrl)
		head.write(
			'No QR code: create a share link and add it when generating the PDF.',
			font,
			8,
			MUTED
		);

	const body = new Column(
		page,
		margin,
		Math.min(head.y, top - qrSize - 16) - 8,
		595.28 - margin * 2,
		54
	);
	let full = false;
	const section = (
		title: string,
		lines: BriefLine[],
		empty = 'Nothing recorded',
		alert = false
	) => {
		if (full) return;
		body.gap(6);
		if (!body.write(title, bold, 11, alert ? ALERT : INK)) return void (full = true);
		if (!lines.length && !body.write(empty, font, 9, MUTED, 8)) return void (full = true);
		for (const item of lines)
			if (
				!body.write(
					`- ${item.text} ${BADGE[item.verification]}`,
					item.emphasis === 'alert' ? bold : font,
					9,
					INK,
					8
				)
			)
				return void (full = true);
	};

	const { allergies } = brief;
	const allergyEmpty =
		allergies.status === 'none_confirmed' && allergies.confirmedAt
			? `No known allergies (confirmed by family on ${formatDate(allergies.confirmedAt)})`
			: 'No allergies recorded';
	section('Allergies', allergies.lines, allergyEmpty, true);
	section('Blood-thinning medicines', brief.bloodThinning, 'None recorded', true);
	section('Conditions', brief.conditions);
	section('Other current medicines', brief.otherMedicines);
	section('Recent admissions (24 months)', brief.recentAdmissions);
	section('Latest results (12 months, as printed)', brief.latestResults);
	section('Baseline function and devices', brief.baseline);
	const tonight = [...brief.tonight.lines];
	if (brief.tonight.lastSeenNormalAt)
		tonight.unshift({
			text: `Last seen normal: ${formatDateTimeIst(new Date(brief.tonight.lastSeenNormalAt))} IST`,
			verification: 'verified'
		});
	section('Tonight', tonight);
	section('Gaps in the records', brief.gaps, 'None found');
	if (full)
		body.write('More in the linked brief. Not everything fits on one page.', bold, 9, ALERT);

	page.drawText(pdfSafe(`${header.notice} It does not give medical advice.`), {
		x: margin,
		y: 30,
		size: 8,
		font,
		color: MUTED
	});
	return pdf.save();
}

/**
 * A printable fold-over wallet card on A4: the front (left) holds the chosen fields, the back
 * (right) the QR to /e/<token>. Cut along the outline and fold in the middle.
 */
export async function renderWalletCardPdf(
	card: CardSnapshot,
	url: string,
	opts: { demo: boolean }
) {
	const pdf = await PDFDocument.create();
	pdf.setTitle('Emergency card');
	pdf.setCreator('CareThread');
	const page = pdf.addPage([595.28, 841.89]);
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

	// ID-1 card size: 85.6 x 54 mm.
	const w = 242.6;
	const h = 153;
	const x = (595.28 - w * 2) / 2;
	const y = 841.89 - 60 - h;
	const outline = { borderColor: MUTED, borderWidth: 0.6, borderDashArray: [3, 3] };
	page.drawRectangle({ x, y, width: w, height: h, ...outline });
	page.drawRectangle({ x: x + w, y, width: w, height: h, ...outline });
	page.drawText('Cut along the dashed line, fold in the middle.', {
		x,
		y: y + h + 10,
		size: 8,
		font,
		color: MUTED
	});

	const front = new Column(page, x + 8, y + h - 4, w - 16, y + 14);
	front.write('EMERGENCY CARD', bold, 9, ALERT);
	if (card.name) front.write(card.name, bold, 9);
	const top = [
		card.age != null && `Age ${card.age}`,
		card.bloodGroup && `Blood group ${card.bloodGroup}`,
		card.preferredLanguage && `Language ${card.preferredLanguage}`
	].filter(Boolean);
	if (top.length) front.write(top.join('  '), font, 7);
	const short = (lines: CardLine[]) =>
		lines.map((l) => l.text.split('. ')[0] + (l.verification === 'verified' ? '' : '*')).join('; ');
	const rows: [string, string][] = [];
	if (card.allergies)
		rows.push([
			'Allergies',
			card.allergies.lines.length
				? short(card.allergies.lines)
				: card.allergies.status === 'none_confirmed'
					? 'No known allergies (family confirmed)'
					: 'None recorded'
		]);
	if (card.bloodThinning)
		rows.push(['Blood thinners', short(card.bloodThinning) || 'None recorded']);
	if (card.conditions) rows.push(['Conditions', short(card.conditions) || 'None recorded']);
	if (card.otherMedicines)
		rows.push(['Other medicines', short(card.otherMedicines) || 'None recorded']);
	if (card.emergencyContacts?.length)
		rows.push(['Contact', card.emergencyContacts.map((c) => `${c.name} ${c.phone}`).join('; ')]);
	for (const [label, value] of rows) if (!front.write(`${label}: ${value}`, font, 6.5)) break;
	page.drawText('* from record, not yet checked by family', {
		x: x + 8,
		y: y + 6,
		size: 5.5,
		font,
		color: MUTED
	});

	const qrSize = 104;
	const image = await qrPng(pdf, url);
	page.drawImage(image, {
		x: x + w + (w - qrSize) / 2,
		y: y + h - qrSize - 12,
		width: qrSize,
		height: qrSize
	});
	const back = new Column(page, x + w + 10, y + h - qrSize - 14, w - 20, y + 4);
	back.write('Scan in an emergency. No PIN needed.', bold, 7);
	back.write(card.notice, font, 6, MUTED);
	if (opts.demo) watermark(page, bold, 40);
	return pdf.save();
}
