import { error } from '@sveltejs/kit';
import { renderWalletCardPdf } from '$lib/server/care/brief/brief-pdf';
import { requireOwnCircle } from '$lib/server/care/brief/circle';
import { getCard, isCurrentCardToken, type CardSnapshot } from '$lib/server/care/emergency-card';
import { isDemoMode } from '$lib/server/config/env';
import { getDb } from '$lib/server/db';
import type { RequestHandler } from './$types';

/**
 * POST form `token`: the wallet card PDF. The token is the one just shown to the owner (only its
 * hash is stored), so it must match the card's current token.
 */
export const POST: RequestHandler = async (event) => {
	const { circleId } = await requireOwnCircle(event, 'emergency_card.edit');
	const form = await event.request.formData().catch(() => null);
	const token = String(form?.get('token') ?? '');
	const db = getDb();
	if (!(await isCurrentCardToken(db, circleId, token)))
		throw error(400, 'This QR is no longer current. Rotate the QR to get a new one.');
	const card = await getCard(db, circleId);
	if (!card) throw error(404, 'Not found');
	const bytes = await renderWalletCardPdf(
		card.snapshot as CardSnapshot,
		`${event.url.origin}/e/${token}`,
		{
			demo: isDemoMode()
		}
	);
	return new Response(bytes as BodyInit, {
		headers: {
			'content-type': 'application/pdf',
			'content-disposition': 'attachment; filename="emergency-wallet-card.pdf"',
			'cache-control': 'no-store'
		}
	});
};
