import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAlert,
	careAuditEvent,
	careBrief,
	careConsent,
	careShare,
	careShareAccess
} from '$lib/server/db/schema/care';
import { hashToken, verifyPin } from '$lib/server/care/shares';
import { actions, load } from '../../src/routes/app/share/+page.server';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';

let db: Database;
let owner: { id: string };
let contributor: { id: string };
let outsider: { id: string };
let circleId: string;

type ActionResult = { status?: number; data?: Record<string, unknown> } & Record<string, unknown>;
type Created = { id: string; url: string; pin: string; qr: string; expiresAt: string };

function post(
	user: { id: string } | undefined,
	action: keyof typeof actions,
	form: Record<string, string>
) {
	const event = fakeEvent({ user, formData: form, url: 'http://localhost/app/share' });
	return actions[action](event as never) as Promise<ActionResult>;
}

async function createAs(user: { id: string }, form: Record<string, string>) {
	const result = await post(user, 'create', form);
	return (result as { created: Created }).created;
}

async function status(promise: Promise<unknown>) {
	try {
		await promise;
		return 200;
	} catch (value) {
		return (value as { status?: number }).status;
	}
}

beforeAll(async () => {
	db = await createTestDb();
	owner = await createUser(db);
	contributor = await createUser(db);
	outsider = await createUser(db);
	circleId = (await createCircle(db, owner.id, { patientName: 'Raman (synthetic)' })).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	const other = await createUser(db);
	const otherCircleId = (await createCircle(db, other.id)).circle.id;
	await addMember(db, otherCircleId, outsider.id, 'contributor', 'removed');
});

describe('creating a share', () => {
	it('owner creates a share: token and PIN are returned once and stored only as hashes', async () => {
		const created = await createAs(owner, {
			scope: 'brief_and_documents',
			expiry: '4h',
			label: 'Hospital E ER'
		});
		expect(created.url).toMatch(/^http:\/\/localhost\/s\/[A-Za-z0-9_-]{43}$/);
		expect(created.pin).toMatch(/^\d{4}$/);
		expect(created.qr.startsWith('data:image/png;base64,')).toBe(true);
		const token = created.url.split('/s/')[1];

		const [row] = await db.select().from(careShare).where(eq(careShare.id, created.id));
		expect(row.tokenHash).toBe(hashToken(token));
		expect(row.tokenHash).not.toContain(token);
		expect(row.pinHash).not.toContain(created.pin);
		expect(row.pinHash.startsWith('scrypt$')).toBe(true);
		expect(await verifyPin(created.pin, row.pinHash)).toBe(true);
		expect(row.scope).toBe('brief_and_documents');
		expect(row.label).toBe('Hospital E ER');
		const hours = (row.expiresAt.getTime() - row.createdAt.getTime()) / 3600_000;
		expect(hours).toBeGreaterThan(3.9);
		expect(hours).toBeLessThan(4.1);

		const [brief] = await db.select().from(careBrief).where(eq(careBrief.id, row.briefId));
		expect(brief.snapshot.header.name).toBe('Raman (synthetic)');
		expect(brief.circleId).toBe(circleId);

		// Nothing about the share is written to the audit log beyond ids and flags.
		const audits = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.resourceId, row.id));
		expect(audits.map((a) => a.eventType)).toEqual(['share.created']);
		expect(JSON.stringify(audits)).not.toContain(token);
		expect(JSON.stringify(audits)).not.toContain(created.pin);
	});

	it('rejects an invalid scope, expiry or label', async () => {
		expect(
			await post(owner, 'create', { scope: 'everything', expiry: '24h', label: '' })
		).toMatchObject({
			status: 400
		});
		expect(await post(owner, 'create', { scope: 'brief', expiry: '1y', label: '' })).toMatchObject({
			status: 400
		});
		expect(
			await post(owner, 'create', { scope: 'brief', expiry: '24h', label: 'x'.repeat(81) })
		).toMatchObject({ status: 400 });
	});

	it('contributor may create a brief-only share but not one with documents', async () => {
		const created = await createAs(contributor, { scope: 'brief', expiry: '24h', label: '' });
		expect(created.pin).toMatch(/^\d{4}$/);
		expect(
			await status(
				post(contributor, 'create', { scope: 'brief_and_documents', expiry: '24h', label: '' })
			)
		).toBe(403);
	});

	it('non-member gets 404 and signed-out gets 401', async () => {
		expect(
			await status(post(outsider, 'create', { scope: 'brief', expiry: '24h', label: '' }))
		).toBe(404);
		expect(
			await status(post(undefined, 'create', { scope: 'brief', expiry: '24h', label: '' }))
		).toBe(401);
		expect(await status(load(fakeEvent({ user: outsider }) as never))).toBe(404);
		expect(await status(load(fakeEvent() as never))).toBe(401);
	});

	it('refuses to share once consent is withdrawn', async () => {
		const solo = await createUser(db);
		const { circle } = await createCircle(db, solo.id);
		await db
			.update(careConsent)
			.set({ status: 'withdrawn', withdrawnAt: new Date() })
			.where(eq(careConsent.circleId, circle.id));
		expect(await post(solo, 'create', { scope: 'brief', expiry: '24h', label: '' })).toMatchObject({
			status: 409
		});
	});
});

describe('share list, revoke and access log', () => {
	it('owner sees shares with their access log and share alerts; contributor sees no log', async () => {
		const created = await createAs(owner, { scope: 'brief', expiry: '7d', label: 'Clinic' });
		await db.insert(careShareAccess).values({ circleId, shareId: created.id, event: 'opened' });
		await db.insert(careAlert).values({
			circleId,
			kind: 'share_opened',
			channel: 'in_app',
			message: "R.'s CareThread brief was opened at 10:00 (Clinic).",
			status: 'unread'
		});

		const data = (await load(fakeEvent({ user: owner }) as never)) as Awaited<
			ReturnType<typeof load>
		>;
		const listed = data.shares.find((s) => s.id === created.id)!;
		expect(listed.status).toBe('active');
		expect(listed.events.map((e) => e.event)).toEqual(['opened']);
		expect(data.alerts[0]).toMatchObject({ unread: true });
		expect(data.canRevoke).toBe(true);
		expect(JSON.stringify(data)).not.toMatch(/tokenHash|pinHash/);

		const asContributor = (await load(fakeEvent({ user: contributor }) as never)) as Awaited<
			ReturnType<typeof load>
		>;
		expect(asContributor.canRevoke).toBe(false);
		expect(asContributor.canSeeLog).toBe(false);
		expect(asContributor.canShareDocuments).toBe(false);
		expect(asContributor.alerts).toEqual([]);
		expect(asContributor.shares.every((s) => s.events.length === 0)).toBe(true);
	});

	it('marks share alerts read (owner only)', async () => {
		await post(owner, 'markAlertsRead', {});
		const unread = await db.select().from(careAlert).where(eq(careAlert.status, 'unread'));
		expect(unread).toEqual([]);
		expect(await status(post(contributor, 'markAlertsRead', {}))).toBe(403);
	});

	it('owner revokes at once; contributor cannot; other circles and bad ids are not found', async () => {
		const created = await createAs(owner, { scope: 'brief', expiry: '24h', label: '' });
		expect(await status(post(contributor, 'revoke', { shareId: created.id }))).toBe(403);
		expect(await status(post(outsider, 'revoke', { shareId: created.id }))).toBe(404);
		expect(await post(owner, 'revoke', { shareId: 'not-a-uuid' })).toMatchObject({ status: 404 });

		// A share in another circle cannot be revoked by this owner.
		const otherOwner = await createUser(db);
		const otherCircle = (await createCircle(db, otherOwner.id)).circle.id;
		const foreign = await createAs(otherOwner, { scope: 'brief', expiry: '24h', label: '' });
		expect(await post(owner, 'revoke', { shareId: foreign.id })).toMatchObject({ status: 404 });
		const [still] = await db.select().from(careShare).where(eq(careShare.id, foreign.id));
		expect(still.revokedAt).toBeNull();
		expect(still.circleId).toBe(otherCircle);

		expect(await post(owner, 'revoke', { shareId: created.id })).toEqual({ revoked: true });
		const data = (await load(fakeEvent({ user: owner }) as never)) as Awaited<
			ReturnType<typeof load>
		>;
		expect(data.shares.find((s) => s.id === created.id)?.status).toBe('revoked');
	});
});
