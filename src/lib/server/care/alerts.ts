import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { user } from '$lib/server/db/schema/auth';
import { careAlert, careCircle } from '$lib/server/db/schema/care';
import { realEmail } from '$lib/server/auth';
import { hasResendConfiguration, hasWhatsAppConfiguration } from '$lib/server/config/env';
import { sendWhatsAppTemplate } from '$lib/server/integrations/meta-whatsapp';
import { sendEmail } from '$lib/server/integrations/resend';
import { safeLog } from '$lib/server/logging';
import { hit } from './rate-limit';

const THROTTLE_SECONDS = 10 * 60;

/**
 * Tells the circle owner something happened (brief opened, card scanned, share locked).
 * `text` must never contain health content: patient initial, time and share label only.
 * WhatsApp when configured, else the owner's email when Resend is configured, otherwise (or if
 * sending fails) an in-app alert. With a
 * `throttleKey`, at most one alert per 10 minutes per key.
 */
export async function sendAlert(
	db: Database,
	circleId: string,
	kind: string,
	text: string,
	throttleKey?: string
): Promise<{ sent: boolean; channel?: 'whatsapp' | 'email' | 'in_app' }> {
	if (throttleKey) {
		const { allowed } = await hit(db, `alert:${throttleKey}`, 1, THROTTLE_SECONDS);
		if (!allowed) return { sent: false };
	}
	const message = text.slice(0, 300);
	if (hasWhatsAppConfiguration()) {
		const [owner] = await db
			.select({ phone: user.phoneNumber })
			.from(careCircle)
			.innerJoin(user, eq(user.id, careCircle.ownerUserId))
			.where(eq(careCircle.id, circleId))
			.limit(1);
		if (owner?.phone) {
			const result = await sendWhatsAppTemplate('alert', owner.phone, [message]);
			await db.insert(careAlert).values({
				circleId,
				kind,
				channel: 'whatsapp',
				message,
				sentAt: result.ok ? new Date() : null,
				status: result.ok ? 'sent' : 'failed'
			});
			if (result.ok) return { sent: true, channel: 'whatsapp' };
			safeLog('warn', 'WhatsApp alert failed; storing in-app alert', {
				circleId,
				eventType: 'alert_whatsapp_failed'
			});
		}
	} else if (hasResendConfiguration()) {
		const [owner] = await db
			.select({ email: user.email })
			.from(careCircle)
			.innerJoin(user, eq(user.id, careCircle.ownerUserId))
			.where(eq(careCircle.id, circleId))
			.limit(1);
		const to = realEmail(owner?.email);
		if (to) {
			const result = await sendEmail({
				to,
				subject: 'CareThread alert',
				text: `${message}

Open CareThread to see the details.`
			});
			await db.insert(careAlert).values({
				circleId,
				kind,
				channel: 'email',
				message,
				sentAt: result.ok ? new Date() : null,
				status: result.ok ? 'sent' : 'failed'
			});
			if (result.ok) return { sent: true, channel: 'email' };
			safeLog('warn', 'Email alert failed; storing in-app alert', {
				circleId,
				eventType: 'alert_email_failed'
			});
		}
	}
	await db
		.insert(careAlert)
		.values({ circleId, kind, channel: 'in_app', message, sentAt: new Date(), status: 'unread' });
	return { sent: true, channel: 'in_app' };
}
