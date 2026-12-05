import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { sendAlert } from '$lib/server/care/alerts';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import { hit } from '$lib/server/care/rate-limit';
import type { Database } from '$lib/server/db';
import { careAlert } from '$lib/server/db/schema/care';
import { emergencyBrief } from '$lib/types/care';
import { createTestDb } from '../helpers/db';
import { createCircle, createUser } from '../helpers/factories';

let db: Database;
let circleId: string;

beforeAll(async () => {
	db = await createTestDb();
	const owner = await createUser(db);
	circleId = (await createCircle(db, owner.id, { patientName: 'R. Test' })).circle.id;
});

describe('rate-limit hit', () => {
	it('allows up to the limit within a window, then refuses', async () => {
		const now = new Date('2026-12-05T10:00:10Z');
		expect(await hit(db, 'pin:a', 2, 60, now)).toEqual({ allowed: true, remaining: 1 });
		expect(await hit(db, 'pin:a', 2, 60, now)).toEqual({ allowed: true, remaining: 0 });
		expect(await hit(db, 'pin:a', 2, 60, now)).toEqual({ allowed: false, remaining: 0 });
	});

	it('starts a fresh count in the next window and keeps keys separate', async () => {
		expect(await hit(db, 'pin:a', 2, 60, new Date('2026-12-05T10:01:05Z'))).toEqual({
			allowed: true,
			remaining: 1
		});
		expect(await hit(db, 'pin:b', 2, 60, new Date('2026-12-05T10:00:10Z'))).toEqual({
			allowed: true,
			remaining: 1
		});
	});
});

describe('sendAlert', () => {
	it('stores an in-app alert when WhatsApp is not configured, throttled per key', async () => {
		expect(await sendAlert(db, circleId, 'share_opened', 'R. brief opened', 'share:1')).toEqual({
			sent: true,
			channel: 'in_app'
		});
		expect(await sendAlert(db, circleId, 'share_opened', 'R. brief opened', 'share:1')).toEqual({
			sent: false
		});
		const rows = await db.select().from(careAlert).where(eq(careAlert.circleId, circleId));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ channel: 'in_app', status: 'unread', kind: 'share_opened' });
	});
});

describe('buildEmergencyBrief stub', () => {
	it('returns a valid brief with the patient header', async () => {
		const brief = await buildEmergencyBrief(db, circleId);
		expect(emergencyBrief.parse(brief)).toBeTruthy();
		expect(brief.header.name).toBe('R. Test');
		expect(brief.allergies.status).toBe('none_recorded');
	});
});
