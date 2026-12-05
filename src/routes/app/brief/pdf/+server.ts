import { error } from '@sveltejs/kit';
import { recordAuditEvent } from '$lib/server/audit';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import { renderBriefPdf } from '$lib/server/care/brief/brief-pdf';
import { requireOwnCircle } from '$lib/server/care/brief/circle';
import { isDemoMode } from '$lib/server/config/env';
import { getDb } from '$lib/server/db';
import type { RequestHandler } from './$types';

/** Only a share link (`/s/…`) of this app may become the PDF's QR code. */
function shareLink(value: string, origin: string) {
	if (!value) return null;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return undefined;
	}
	if (url.origin !== origin || !/^\/s\/[A-Za-z0-9_-]{16,}$/.test(url.pathname)) return undefined;
	return url.href;
}

/** POST form (`link` optional): the one-page A4 brief as a PDF download. */
export const POST: RequestHandler = async (event) => {
	const { circleId, userId } = await requireOwnCircle(event, 'brief.create');
	const form = await event.request.formData().catch(() => null);
	const qrUrl = shareLink(String(form?.get('link') ?? '').trim(), event.url.origin);
	if (qrUrl === undefined)
		throw error(400, 'Paste a share link from this app (it starts with /s/), or leave it empty.');

	const db = getDb();
	const brief = await buildEmergencyBrief(db, circleId);
	const bytes = await renderBriefPdf(brief, { qrUrl, demo: isDemoMode() });
	await recordAuditEvent(db, {
		action: 'brief.pdf_generated',
		actorId: userId,
		circleId,
		resourceType: 'brief',
		requestId: event.locals.requestId,
		metadata: { withQr: Boolean(qrUrl) }
	});
	return new Response(bytes as BodyInit, {
		headers: {
			'content-type': 'application/pdf',
			'content-disposition': 'attachment; filename="emergency-brief.pdf"',
			'cache-control': 'no-store'
		}
	});
};
