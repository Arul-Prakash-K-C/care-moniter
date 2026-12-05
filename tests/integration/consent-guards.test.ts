import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import { careConsent, careDocument, careEmergencyCard } from '$lib/server/db/schema/care';
import { withdrawConsent } from '$lib/server/care/consent';
import { createUploadedDocument, importSimulatedAbdm } from '$lib/server/care/documents';
import { openCard, rotateCard, saveCard } from '$lib/server/care/emergency-card';
import { actions as uploadActions } from '../../src/routes/app/upload/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { createCircle, createUser } from '../helpers/factories';

vi.mock('$env/dynamic/private', () => ({ env: { DEMO_MODE: 'false', PROCESS_INLINE: 'false' } }));

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 1, 2, 3, 7]);
const photo = () => new File([png], 'page.png', { type: 'image/png' });
const bundle = {
	documents: [{ title: 'Synthetic discharge', text: 'Synthetic text', extraction: null }]
} as never;

let db: Database;

async function circleWithoutConsent() {
	const owner = await createUser(db);
	const { circle } = await createCircle(db, owner.id);
	await withdrawConsent(db, { circleId: circle.id, userId: owner.id });
	return { ownerId: owner.id, circleId: circle.id };
}

async function documentsOf(circleId: string) {
	return db.select().from(careDocument).where(eq(careDocument.circleId, circleId));
}

beforeAll(async () => {
	db = await createTestDb();
});

describe('H1: no upload without granted consent', () => {
	it('refuses an upload and an ABDM import after consent is withdrawn', async () => {
		const { ownerId, circleId } = await circleWithoutConsent();
		const access = { userId: ownerId, circleId, role: 'owner' as const };
		await expect(
			createUploadedDocument(db, access, { files: [photo()], source: 'caregiver_upload' })
		).rejects.toMatchObject({ code: 'CONFLICT' });
		await expect(importSimulatedAbdm(db, access, bundle)).rejects.toMatchObject({
			code: 'CONFLICT'
		});
		expect(await documentsOf(circleId)).toEqual([]);
	});

	it('refuses an upload when consent was never recorded, and the upload page shows why', async () => {
		const owner = await createUser(db);
		const { circle } = await createCircle(db, owner.id);
		await db.delete(careConsent).where(eq(careConsent.circleId, circle.id));
		const [ownerId, circleId] = [owner.id, circle.id];
		const formData = new FormData();
		formData.append('pages', photo());
		const result = await uploadActions.upload(
			fakeEvent({ user: { id: ownerId }, formData, url: 'http://localhost/app/upload' }) as never
		);
		expect(result).toMatchObject({
			status: 409,
			data: { message: expect.stringContaining('Consent') }
		});
		expect(await documentsOf(circleId)).toEqual([]);
	});
});

describe('H2: the emergency card follows consent', () => {
	it('refuses to save or re-enable without consent, and /e stops opening', async () => {
		const owner = await createUser(db);
		const { circle } = await createCircle(db, owner.id);
		const actor = { userId: owner.id, circleId: circle.id };
		const { token } = await saveCard(db, actor, ['allergies']);
		expect(await openCard(db, token!, { userAgent: null })).not.toBeNull();

		await withdrawConsent(db, actor);
		await expect(rotateCard(db, actor, { enable: true })).rejects.toMatchObject({
			code: 'CONFLICT'
		});
		await expect(saveCard(db, actor, ['allergies'])).rejects.toMatchObject({ code: 'CONFLICT' });
		// Even if the card row were switched back on, no consent means not found.
		await db
			.update(careEmergencyCard)
			.set({ enabled: true })
			.where(eq(careEmergencyCard.circleId, circle.id));
		expect(await openCard(db, token!, { userAgent: null })).toBeNull();
	});
});
