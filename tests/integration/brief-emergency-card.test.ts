import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAlert,
	careAllergy,
	careAuditEvent,
	careCondition,
	careEmergencyCard
} from '$lib/server/db/schema/care';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';
import { actions, load } from '../../src/routes/app/emergency-card/+page.server';
import { POST as wallet } from '../../src/routes/app/emergency-card/wallet/+server';
import { load as openCardPage } from '../../src/routes/e/[token]/+page.server';

let db: Database;
let circleId: string;
let owner: { id: string };
let contributor: { id: string };
let outsider: { id: string };

beforeAll(async () => {
	db = await createTestDb();
	owner = await createUser(db);
	contributor = await createUser(db);
	outsider = await createUser(db);
	circleId = (await createCircle(db, owner.id, { patientName: 'Raman (synthetic)' })).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	await db.insert(careAllergy).values({
		circleId,
		substance: 'Penicillin',
		reaction: 'rash',
		recordedBy: 'document',
		verification: 'verified'
	});
	await db.insert(careCondition).values({ circleId, text: 'Epilepsy' });
});

const app = (user?: { id: string }, extra: Parameters<typeof fakeEvent>[0] = {}) =>
	fakeEvent({ user, url: 'http://localhost/app/emergency-card', ...extra }) as never;

let ipCounter = 0;
/** A request to /e/<token> from its own client address (the route rate-limits per address). */
const visit = (token: string, ip = `10.0.0.${++ipCounter}`) => {
	const event = fakeEvent({
		url: `http://localhost/e/${token}`,
		params: { token },
		headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' }
	});
	return openCardPage(Object.assign(event, { getClientAddress: () => ip }) as never);
};

const fieldsForm = (fields: string[]) => {
	const formData = new FormData();
	for (const field of fields) formData.append('field', field);
	return formData;
};

type Issued = { issued: { token: string; url: string; qr: string } | null };
let token = '';

describe('emergency card setup', () => {
	it('lets the owner create a card and returns the token once (only its hash is stored)', async () => {
		const result = (await actions.save(
			app(owner, { formData: fieldsForm(['name', 'allergies', 'bloodGroup']) })
		)) as Issued;
		expect(result.issued?.url).toMatch(/^http:\/\/localhost\/e\/[A-Za-z0-9_-]{43}$/);
		expect(result.issued?.qr).toMatch(/^data:image\/png;base64,/);
		token = result.issued!.token;
		const [card] = await db.select().from(careEmergencyCard);
		expect(card.tokenHash).not.toContain(token);
		expect(card.tokenHash).toMatch(/^[0-9a-f]{64}$/);
		expect(card.fields).toEqual(['name', 'allergies', 'bloodGroup']);
	});

	it('snapshots only the chosen fields, with badges but no source links', async () => {
		const [card] = await db.select().from(careEmergencyCard);
		const snapshot = card.snapshot as Record<string, unknown>;
		expect(Object.keys(snapshot).sort()).toEqual(
			['allergies', 'bloodGroup', 'generatedAt', 'name', 'notice'].sort()
		);
		expect(snapshot.allergies).toMatchObject({
			status: 'listed',
			lines: [{ text: 'Penicillin, reaction: rash', verification: 'verified' }]
		});
		expect(JSON.stringify(snapshot)).not.toContain('source');
		expect(JSON.stringify(snapshot)).not.toContain('Epilepsy');
	});

	it('keeps the token on later saves', async () => {
		const result = (await actions.save(
			app(owner, { formData: fieldsForm(['name', 'allergies', 'conditions']) })
		)) as Issued;
		expect(result.issued).toBeNull();
		await expect(visit(token)).resolves.toMatchObject({ card: { name: 'Raman (synthetic)' } });
	});

	it('refuses empty or unknown field choices', async () => {
		expect(await actions.save(app(owner, { formData: fieldsForm([]) }))).toMatchObject({
			status: 400
		});
		expect(
			await actions.save(app(owner, { formData: fieldsForm(['name', 'aadhaar']) }))
		).toMatchObject({
			status: 400
		});
	});

	it('lets a contributor view but not change the card; 404 for non-members; 401 signed out', async () => {
		const data = (await load(app(contributor))) as { canEdit: boolean; views: unknown[] };
		expect(data.canEdit).toBe(false);
		expect(data.views).toEqual([]); // access_log.view is owner-only
		for (const action of [actions.save, actions.rotate, actions.disable, actions.enable])
			await expect(
				action(app(contributor, { formData: fieldsForm(['name']) }))
			).rejects.toMatchObject({
				status: 403
			});
		await expect(load(app(outsider))).rejects.toMatchObject({ status: 404 });
		await expect(load(app())).rejects.toMatchObject({ status: 401 });
		await expect(actions.rotate(app(outsider))).rejects.toMatchObject({ status: 404 });
		await expect(actions.rotate(app())).rejects.toMatchObject({ status: 401 });
	});
});

describe('/e/[token]', () => {
	it('shows the card with no PIN, logs the view and alerts the owner without health content', async () => {
		const before = await db.select().from(careAlert).where(eq(careAlert.circleId, circleId));
		const data = await visit(token);
		expect(data).toMatchObject({ card: { name: 'Raman (synthetic)' } });
		const views = await db
			.select()
			.from(careAuditEvent)
			.where(
				and(
					eq(careAuditEvent.circleId, circleId),
					eq(careAuditEvent.eventType, 'emergency_card.viewed')
				)
			);
		expect(views.length).toBeGreaterThanOrEqual(2);
		expect(views.at(-1)?.metadata).toEqual({ userAgentClass: 'mobile' });
		const alerts = await db.select().from(careAlert).where(eq(careAlert.circleId, circleId));
		expect(alerts).toHaveLength(Math.max(1, before.length));
		const message = alerts[0].message;
		expect(message).toMatch(/^R\.'s CareThread emergency card was viewed at \d{2}:\d{2} IST\.$/);
		for (const word of ['Penicillin', 'Epilepsy', 'rash', 'Raman'])
			expect(message).not.toContain(word);
	});

	it('throttles alerts to one per 10 minutes per card but logs every view', async () => {
		const count = async (table: typeof careAlert | typeof careAuditEvent) =>
			(await db.select().from(table).where(eq(table.circleId, circleId))).length;
		const alertsBefore = await count(careAlert);
		const auditBefore = await count(careAuditEvent);
		await visit(token);
		await visit(token);
		expect(await count(careAlert)).toBe(alertsBefore);
		expect(await count(careAuditEvent)).toBe(auditBefore + 2);
	});

	it('returns 404 for unknown and malformed tokens', async () => {
		await expect(visit('A'.repeat(43))).rejects.toMatchObject({ status: 404 });
		await expect(visit('not-a-token')).rejects.toMatchObject({ status: 404 });
	});

	it('rate-limits each client address (30 a minute)', async () => {
		const ip = '10.9.9.9';
		for (let i = 0; i < 30; i += 1)
			await Promise.resolve(visit('B'.repeat(43), ip)).catch(() => undefined);
		await expect(visit(token, ip)).rejects.toMatchObject({ status: 429 });
	});

	it('fails closed after rotation: the old token is dead, the new one works', async () => {
		const result = (await actions.rotate(app(owner))) as Issued;
		const fresh = result.issued!.token;
		expect(fresh).not.toBe(token);
		await expect(visit(token)).rejects.toMatchObject({ status: 404 });
		await expect(visit(fresh)).resolves.toBeTruthy();
		token = fresh;
	});

	it('fails closed when disabled; turning it on issues a new token', async () => {
		expect(await actions.disable(app(owner))).toMatchObject({ disabled: true });
		await expect(visit(token)).rejects.toMatchObject({ status: 404 });
		const result = (await actions.enable(app(owner))) as Issued;
		await expect(visit(token)).rejects.toMatchObject({ status: 404 });
		await expect(visit(result.issued!.token)).resolves.toBeTruthy();
		token = result.issued!.token;
	});

	it('shows the owner recent views', async () => {
		const data = (await load(app(owner))) as { views: { at: string; device: string }[] };
		expect(data.views.length).toBeGreaterThan(0);
		expect(data.views[0].device).toBe('mobile');
	});
});

describe('POST /app/emergency-card/wallet', () => {
	const post = (user: { id: string } | undefined, value: string) =>
		wallet(
			fakeEvent({
				user,
				method: 'POST',
				url: 'http://localhost/app/emergency-card/wallet',
				formData: { token: value }
			}) as never
		);

	it('returns the wallet card PDF for the current token', async () => {
		const response = await post(owner, token);
		expect(response.headers.get('content-type')).toBe('application/pdf');
		const bytes = new Uint8Array(await response.arrayBuffer());
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
	});

	it('refuses an old token, a contributor, a non-member and a signed-out caller', async () => {
		await expect(post(owner, 'C'.repeat(43))).rejects.toMatchObject({ status: 400 });
		await expect(post(contributor, token)).rejects.toMatchObject({ status: 403 });
		await expect(post(outsider, token)).rejects.toMatchObject({ status: 404 });
		await expect(post(undefined, token)).rejects.toMatchObject({ status: 401 });
	});
});
