import type { BriefLine } from '$lib/types/care';

type Line = Pick<BriefLine, 'text' | 'verification'>;
export type LockScreenCard = {
	name?: string;
	age?: number | null;
	bloodGroup?: string | null;
	allergies?: { status: string; lines: Line[] };
	bloodThinning?: Line[];
	conditions?: Line[];
	emergencyContacts?: { name: string; phone: string }[];
};

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
	const out: string[] = [];
	let current = '';
	for (const word of text.split(/\s+/)) {
		const next = current ? `${current} ${word}` : word;
		if (ctx.measureText(next).width <= width || !current) current = next;
		else {
			out.push(current);
			current = word;
		}
	}
	if (current) out.push(current);
	return out;
}

const firstSentence = (lines: Line[]) =>
	lines.map((l) => l.text.split('. ')[0] + (l.verification === 'verified' ? '' : ' *')).join('; ');

/**
 * Draws the emergency card and its QR on a phone-sized canvas (1080 x 2340) and returns a PNG.
 * The top third stays plain so the lock-screen clock does not cover anything. Browser only.
 */
export async function renderLockScreen(card: LockScreenCard, qrDataUrl: string): Promise<Blob> {
	const width = 1080;
	const height = 2340;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available.');

	ctx.fillStyle = '#18312e';
	ctx.fillRect(0, 0, width, height);
	const pad = 70;
	const top = 760;
	ctx.fillStyle = '#ffffff';
	ctx.beginPath();
	ctx.roundRect(pad - 20, top, width - (pad - 20) * 2, height - top - 120, 40);
	ctx.fill();

	const font = 'Manrope, "Noto Sans Tamil", system-ui, sans-serif';
	let y = top + 90;
	ctx.fillStyle = '#d4452e';
	ctx.font = `800 54px ${font}`;
	ctx.fillText('EMERGENCY  ·  அவசரம்', pad + 20, y);
	ctx.fillStyle = '#18312e';
	if (card.name) {
		y += 80;
		ctx.font = `800 64px ${font}`;
		for (const part of wrap(ctx, card.name, width - pad * 2 - 40).slice(0, 2)) {
			ctx.fillText(part, pad + 20, y);
			y += 72;
		}
		y -= 72;
	}
	const facts = [
		card.age != null && `Age ${card.age}`,
		card.bloodGroup && `Blood group ${card.bloodGroup}`
	].filter(Boolean);
	if (facts.length) {
		y += 64;
		ctx.font = `600 42px ${font}`;
		ctx.fillText(facts.join('   '), pad + 20, y);
	}

	const rows: [string, string][] = [];
	if (card.allergies)
		rows.push([
			'Allergies',
			card.allergies.lines.length
				? firstSentence(card.allergies.lines)
				: card.allergies.status === 'none_confirmed'
					? 'No known allergies (family confirmed)'
					: 'None recorded'
		]);
	if (card.bloodThinning)
		rows.push(['Blood thinners', firstSentence(card.bloodThinning) || 'None recorded']);
	if (card.conditions) rows.push(['Conditions', firstSentence(card.conditions) || 'None recorded']);
	if (card.emergencyContacts?.length)
		rows.push(['Call', card.emergencyContacts.map((c) => `${c.name} ${c.phone}`).join('; ')]);

	const qrSize = 520;
	const qrTop = height - 120 - qrSize - 150;
	for (const [label, value] of rows) {
		y += 70;
		if (y > qrTop - 60) break;
		ctx.font = `800 38px ${font}`;
		ctx.fillStyle = label === 'Call' ? '#18312e' : '#d4452e';
		ctx.fillText(label, pad + 20, y);
		ctx.fillStyle = '#18312e';
		ctx.font = `500 38px ${font}`;
		for (const part of wrap(ctx, value, width - pad * 2 - 40).slice(0, 3)) {
			y += 48;
			if (y > qrTop - 30) break;
			ctx.fillText(part, pad + 20, y);
		}
	}

	const image = new Image();
	image.src = qrDataUrl;
	await image.decode();
	ctx.drawImage(image, (width - qrSize) / 2, qrTop, qrSize, qrSize);
	ctx.fillStyle = '#18312e';
	ctx.font = `700 40px ${font}`;
	ctx.textAlign = 'center';
	ctx.fillText('Scan in an emergency. No PIN needed.', width / 2, qrTop + qrSize + 64);
	ctx.font = `500 30px ${font}`;
	ctx.fillStyle = '#71827b';
	ctx.fillText('* from record, not yet checked by family', width / 2, qrTop + qrSize + 112);

	return new Promise((resolve, reject) =>
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG failed'))), 'image/png')
	);
}
