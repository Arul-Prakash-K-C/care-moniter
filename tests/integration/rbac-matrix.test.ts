import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from '$lib/server/db';
import {
	careBrief,
	careDocument,
	careDocumentPage,
	careMedication,
	careProcessingJob,
	careShare,
	careTaskMetric
} from '$lib/server/db/schema/care';
import { can, type Capability, type CapabilityContext } from '$lib/server/care/capabilities';
import type { EmergencyBrief } from '$lib/types/care';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createFact, createUser } from '../helpers/factories';

// The access matrix (MASTER_PROMPT section 5, 9 and 10): every load, form action and endpoint
// under /app, /api, /s and /e, discovered from the filesystem, against every actor. A route
// without an entry below fails the "every route has an entry" test, so new routes must be
// classified here. Expected outcomes come from the spec's capability table, not from the code.

const CRON_SECRET = 'test-cron-secret-0123456789';
vi.mock('$env/dynamic/private', () => ({
	env: {
		DEMO_MODE: 'true',
		DOCUMENT_INTELLIGENCE_PROVIDER: 'unavailable',
		BETTER_AUTH_SECRET: 'rbac-matrix-secret-rbac-matrix-secret-0123',
		CRON_SECRET: 'test-cron-secret-0123456789',
		PROCESS_INLINE: 'false'
	}
}));
const storage = vi.hoisted(() => ({ provider: null as unknown }));
vi.mock('$lib/server/integrations/storage', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/server/integrations/storage')>();
	return { ...original, getObjectStorageProvider: () => storage.provider };
});
const { LocalDiskObjectStorageProvider } = await import('$lib/server/integrations/storage');
const { createUploadedDocument } = await import('$lib/server/care/documents');
const { createShare, createSessionValue, revokeShare, SHARE_COOKIE } =
	await import('$lib/server/care/shares');
const { saveCard, rotateCard, disableCard } = await import('$lib/server/care/emergency-card');

type Outcome = 'ok' | 'pin' | 'signin' | 401 | 403 | 404 | 410;
type AppActor = 'owner' | 'contributor' | 'removed' | 'otherOwner' | 'signedOut';
type ShareActor = 'shareSession' | 'noShareSession' | 'ownerNoShareSession' | 'expired' | 'revoked';
type CardActor = 'cardToken' | 'rotatedToken' | 'disabledCard' | 'unknownToken';
type Actor = AppActor | ShareActor | CardActor | 'cron';

type World = Awaited<ReturnType<typeof world>>;
type Form = Record<string, string>;
type Entry = {
	expect: Partial<Record<Actor, Outcome>>;
	params?: (w: World) => Record<string, string>;
	form?: (w: World, actor: Actor) => Promise<Form> | Form;
};

let db: Database;
let storageRoot: string;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

/** A circle with every kind of resource the routes act on, plus outsiders. */
async function world() {
	const owner = await createUser(db);
	const contributor = await createUser(db);
	const removed = await createUser(db);
	const otherOwner = await createUser(db);
	const { circle } = await createCircle(db, owner.id);
	await addMember(db, circle.id, contributor.id);
	await addMember(db, circle.id, removed.id, 'contributor', 'removed');
	const other = await createCircle(db, otherOwner.id, { name: 'Other circle' });
	// The other circle has its own card, so its owner's card actions act on that card.
	await saveCard(db, { userId: otherOwner.id, circleId: other.circle.id }, ['name']);
	const access = { userId: owner.id, circleId: circle.id, role: 'owner' as const };

	const { documentId } = await createUploadedDocument(db, access, {
		files: [new File([png], 'page.png', { type: 'image/png' })],
		source: 'caregiver_upload'
	});
	// A failed document, so "Try again" has something to retry.
	await db
		.update(careProcessingJob)
		.set({ status: 'failed', attempts: 3 })
		.where(eq(careProcessingJob.documentId, documentId));
	await db.update(careDocument).set({ status: 'failed' }).where(eq(careDocument.id, documentId));
	const [page] = await db
		.select()
		.from(careDocumentPage)
		.where(eq(careDocumentPage.documentId, documentId));

	const newShare = async () => {
		const created = await createShare(db, access, {
			scope: 'brief_and_documents',
			expiry: '24h',
			label: 'Hospital E ER'
		});
		const [brief] = await db
			.select()
			.from(careBrief)
			.where(eq(careBrief.id, created.share.briefId));
		const snapshot: EmergencyBrief = {
			...brief.snapshot,
			bloodThinning: [
				{
					text: 'Clopidogrel 75 mg, once daily',
					verification: 'auto',
					source: { documentId, pageNo: 1 }
				}
			]
		};
		await db.update(careBrief).set({ snapshot }).where(eq(careBrief.id, created.share.briefId));
		return created;
	};
	const live = await newShare();
	const expired = await newShare();
	await db
		.update(careShare)
		.set({ expiresAt: new Date(Date.now() - 60_000) })
		.where(eq(careShare.id, expired.share.id));
	const revoked = await newShare();
	await revokeShare(db, access, revoked.share.id);

	const actor = { userId: owner.id, circleId: circle.id };
	const rotated = (await saveCard(db, actor, ['name', 'allergies'])).token!;
	const card = (await rotateCard(db, actor))!.token;

	return {
		users: { owner, contributor, removed, otherOwner },
		circleId: circle.id,
		access,
		documentId,
		pageId: page.id,
		live,
		expired,
		revoked,
		card,
		rotated,
		disableCard: () => disableCard(db, actor),
		fact: () => createFact(db, circle.id, documentId).then((row) => row.id),
		medication: async () => {
			const [row] = await db
				.insert(careMedication)
				.values({ circleId: circle.id, genericName: 'clopidogrel', displayName: 'Clopidogrel' })
				.returning();
			return row.id;
		},
		metric: async () => {
			const [row] = await db
				.insert(careTaskMetric)
				.values({ circleId: circle.id, task: 'build_brief', mode: 'paper', startedAt: new Date() })
				.returning();
			return row.id;
		},
		member: async () => (await addMember(db, circle.id, (await createUser(db)).id)).id,
		shareId: async () => (await newShare()).share.id
	};
}

// --- expected outcomes from the spec ------------------------------------------------------

/**
 * A circle route that needs `capability` on the caller's own circle. `idBound`: the request
 * names a resource of circle A, so another circle's owner must get 404, not act on it.
 */
function member(
	capability: Capability,
	opts: { idBound?: boolean; ctx?: CapabilityContext } = {}
): Entry['expect'] {
	return {
		owner: 'ok',
		contributor: can('contributor', capability, opts.ctx) ? 'ok' : 403,
		removed: 404,
		otherOwner: opts.idBound ? 404 : 'ok',
		signedOut: 'signin'
	};
}
const shareAccess = (withSession: Outcome, without: Outcome): Entry['expect'] => ({
	shareSession: withSession,
	noShareSession: without,
	ownerNoShareSession: without,
	expired: 410,
	revoked: 410
});

const view = { expect: member('record.view') };

/** Keyed by `<route id> <load | action:<name> | METHOD>`. */
const matrix: Record<string, Entry | Entry[]> = {
	'/app load': view,
	'/app/brief load': { expect: member('brief.create') },
	'/app/brief action:saveNote': {
		expect: member('brief.create'),
		form: () => ({ transcript: 'Fell at home at 9 pm.', language: 'en', lastSeenNormal: '' })
	},
	'/app/brief action:pinTests': { expect: member('brief.create'), form: () => ({}) },
	'/app/brief/pdf POST': { expect: member('brief.create'), form: () => ({ link: '' }) },
	// No audio is attached, so nothing reaches the transcription provider.
	'/app/brief/transcribe POST': { expect: member('brief.create'), form: () => ({}) },
	'/app/circle load': view,
	'/app/circle action:invite': {
		expect: member('member.manage'),
		form: () => ({ phone: `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` })
	},
	'/app/circle action:remove': {
		expect: member('member.manage', { idBound: true }),
		form: async (w) => ({ memberId: await w.member() })
	},
	'/app/conditions load': view,
	// Adding an allergy or confirming "no known allergies" changes what the brief asserts, so it
	// sits with confirming extracted facts (fact.verify, owner only).
	'/app/conditions action:addAllergy': {
		expect: member('fact.verify'),
		form: () => ({ substance: 'Penicillin', reaction: 'Rash' })
	},
	'/app/conditions action:confirmNoKnownAllergies': {
		expect: member('fact.verify'),
		form: () => ({})
	},
	'/app/consent load': view,
	'/app/consent action:sendPatientOtp': { expect: member('consent.manage'), form: () => ({}) },
	'/app/consent action:verifyPatientOtp': { expect: member('consent.manage'), form: () => ({}) },
	'/app/consent action:declareGuardian': {
		expect: member('consent.manage'),
		form: () => ({ relation: 'Daughter', declaration: 'on' })
	},
	'/app/consent action:withdraw': { expect: member('consent.manage'), form: () => ({}) },
	'/app/documents load': view,
	'/app/documents/[id] load': {
		expect: member('record.view', { idBound: true }),
		params: (w) => ({ id: w.documentId })
	},
	'/app/documents/[id] action:retry': {
		expect: member('document.upload', { idBound: true }),
		params: (w) => ({ id: w.documentId }),
		form: () => ({})
	},
	'/app/emergency-card load': view,
	'/app/emergency-card action:save': {
		expect: member('emergency_card.edit'),
		form: () => ({ field: 'name' })
	},
	'/app/emergency-card action:rotate': { expect: member('emergency_card.edit'), form: () => ({}) },
	'/app/emergency-card action:enable': { expect: member('emergency_card.edit'), form: () => ({}) },
	'/app/emergency-card action:disable': { expect: member('emergency_card.edit'), form: () => ({}) },
	'/app/emergency-card/wallet POST': {
		expect: member('emergency_card.edit'),
		form: (w) => ({ token: w.card })
	},
	'/app/labs load': view,
	'/app/medicines load': view,
	'/app/medicines action:setStatus': {
		expect: member('medication.edit', { idBound: true }),
		form: async (w) => ({ medicationId: await w.medication(), status: 'taking' })
	},
	'/app/metrics load': view,
	// Task timings hold no health content; both roles run them (note.add).
	'/app/metrics action:start': {
		expect: member('note.add'),
		form: () => ({ task: 'find_five_facts', mode: 'app' })
	},
	'/app/metrics action:stop': {
		expect: member('note.add', { idBound: true }),
		form: async (w) => ({
			metricId: await w.metric(),
			factsFound: '5',
			questionsAsked: '1',
			effortRating: '2'
		})
	},
	'/app/metrics action:cancel': {
		expect: member('note.add', { idBound: true }),
		form: async (w) => ({ metricId: await w.metric() })
	},
	// Onboarding is for any signed-in user: someone with no circle creates one; members are sent
	// on (redirect) and the service refuses a second circle (409), which is not an access denial.
	'/app/onboarding load': {
		expect: { owner: 'ok', contributor: 'ok', removed: 'ok', otherOwner: 'ok', signedOut: 'signin' }
	},
	'/app/onboarding action:create': {
		expect: {
			owner: 'ok',
			contributor: 'ok',
			removed: 'ok',
			otherOwner: 'ok',
			signedOut: 'signin'
		},
		form: () => ({ circleName: 'New circle', displayName: 'Patient (synthetic)' })
	},
	'/app/onboarding action:sendPatientOtp': { expect: member('consent.manage'), form: () => ({}) },
	'/app/onboarding action:verifyPatientOtp': { expect: member('consent.manage'), form: () => ({}) },
	'/app/onboarding action:declareGuardian': {
		expect: member('consent.manage'),
		form: () => ({ relation: 'Daughter', declaration: 'on' })
	},
	'/app/onboarding action:invite': {
		expect: member('member.manage'),
		form: () => ({ phone: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` })
	},
	'/app/review load': view,
	// The patient switcher names circle A: only its active members may select it.
	'/app/switch POST': {
		expect: member('record.view', { idBound: true }),
		form: (w) => ({ circleId: w.circleId })
	},
	...Object.fromEntries(
		(['verify', 'correct', 'reject'] as const).map((decision) => [
			`/app/review action:${decision}`,
			{
				expect: member('fact.verify', { idBound: true }),
				form: async (w: World) => ({
					factId: await w.fact(),
					...(decision === 'correct' ? { 'value.name_as_written': 'Clopidogrel' } : {})
				})
			}
		])
	),
	'/app/settings load': view,
	'/app/settings action:language': { expect: member('record.view'), form: () => ({ lang: 'ta' }) },
	'/app/settings action:delete': {
		expect: member('data.delete'),
		form: () => ({ confirm: 'DELETE' })
	},
	'/app/settings/export POST': { expect: member('data.export'), form: () => ({}) },
	'/app/share load': view,
	'/app/share action:create': [
		{
			expect: member('share.create', { ctx: { shareScope: 'brief_and_documents' } }),
			form: () => ({ scope: 'brief_and_documents', expiry: '24h', label: 'Hospital E' })
		},
		// Contributors may share the emergency brief alone ("emergency only").
		{
			expect: member('share.create', { ctx: { shareScope: 'brief' } }),
			form: () => ({ scope: 'brief', expiry: '4h', label: 'Hospital E' })
		}
	],
	'/app/share action:revoke': {
		expect: member('share.revoke', { idBound: true }),
		form: async (w) => ({ shareId: await w.shareId() })
	},
	'/app/share action:markAlertsRead': { expect: member('access_log.view'), form: () => ({}) },
	'/app/timeline load': view,
	'/app/upload load': { expect: member('document.upload') },
	// An empty upload fails validation (400) after the access check.
	'/app/upload action:upload': { expect: member('document.upload'), form: () => ({}) },
	'/app/upload action:abdm': { expect: member('document.upload'), form: () => ({}) },

	'/api/files/[pageId] GET': {
		expect: member('record.view', { idBound: true }),
		params: (w) => ({ pageId: w.pageId })
	},
	'/api/health GET': {
		expect: { owner: 'ok', contributor: 'ok', removed: 'ok', otherOwner: 'ok', signedOut: 'ok' }
	},
	...Object.fromEntries(
		(['GET', 'POST'] as const).map((method) => [
			`/api/jobs/process ${method}`,
			{
				// Only the cron bearer; a user session is not enough.
				expect: { owner: 401, contributor: 401, removed: 401, signedOut: 401, cron: 'ok' }
			}
		])
	),

	// Clinician link: token + PIN session only, never an account (section 9).
	'/s/[token] load': { expect: shareAccess('ok', 'pin') },
	'/s/[token] action:pin': {
		expect: shareAccess('ok', 'ok'),
		form: (w, actor) => ({ pin: actor === 'shareSession' ? w.live.pin : '0000' })
	},
	'/s/[token] action:review': { expect: shareAccess('ok', 401), form: () => ({}) },
	'/s/[token] action:note': {
		expect: shareAccess('ok', 401),
		form: () => ({ text: 'Seen in the ER, CT done.', authorLabel: 'ER doctor' })
	},
	'/s/[token]/file/[pageId] GET': {
		expect: shareAccess('ok', 401),
		params: (w) => ({ pageId: w.pageId })
	},

	// Emergency card: token only, no PIN by design (section 10).
	'/e/[token] load': {
		expect: { cardToken: 'ok', rotatedToken: 404, disabledCard: 404, unknownToken: 404 }
	}
};

// --- discovery ----------------------------------------------------------------------------

const files = import.meta.glob([
	'../../src/routes/{app,api,s,e}/**/+page.server.ts',
	'../../src/routes/{app,api,s,e}/**/+server.ts'
]);
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Handler = (event: RequestEvent) => unknown;
type Discovered = { key: string; routeId: string; run: Handler; isAction: boolean };

async function discover() {
	const found: Discovered[] = [];
	for (const [file, load] of Object.entries(files)) {
		const routeId = file
			.replace('../../src/routes', '')
			.replace(/\/\+(page\.server|server)\.ts$/, '');
		const mod = (await load()) as Record<string, unknown>;
		if (file.endsWith('+page.server.ts')) {
			if (typeof mod.load === 'function')
				found.push({ key: `${routeId} load`, routeId, run: mod.load as Handler, isAction: false });
			for (const [name, action] of Object.entries((mod.actions ?? {}) as Record<string, Handler>))
				found.push({ key: `${routeId} action:${name}`, routeId, run: action, isAction: true });
		} else
			for (const method of methods)
				if (typeof mod[method] === 'function')
					found.push({
						key: `${routeId} ${method}`,
						routeId,
						run: mod[method] as Handler,
						isAction: false
					});
	}
	return found;
}

// --- running one case ---------------------------------------------------------------------

function fromStatus(status: number): Outcome {
	if (status === 401 || status === 403 || status === 404 || status === 410) return status;
	return 'ok';
}

/** What the caller got: past the access check ('ok'), sent to sign in, or a denial status. */
async function outcomeOf(run: () => unknown): Promise<Outcome | string> {
	try {
		const result = (await run()) as Record<string, unknown> | Response | undefined;
		if (result instanceof Response) return fromStatus(result.status);
		if (result && typeof result.status === 'number' && 'data' in result)
			return fromStatus(result.status); // ActionFailure from fail()
		if (result && result.unlocked === false) return 'pin';
		return 'ok';
	} catch (thrown) {
		if (isRedirect(thrown)) return thrown.location.startsWith('/sign-in') ? 'signin' : 'ok';
		if (isHttpError(thrown)) return fromStatus(thrown.status);
		// Anything else would be a 500 in the app: report it so the case fails visibly.
		return `threw ${thrown instanceof Error ? `${thrown.name}: ${thrown.message}` : String(thrown)}`;
	}
}

async function eventFor(w: World, item: Discovered, entry: Entry, actor: Actor) {
	const users = w.users as Record<string, { id: string; phoneNumber: string | null }>;
	const signedIn: Partial<Record<Actor, string>> = {
		owner: users.owner.id,
		contributor: users.contributor.id,
		removed: users.removed.id,
		otherOwner: users.otherOwner.id,
		ownerNoShareSession: users.owner.id
	};
	const params: Record<string, string> = { ...(entry.params?.(w) ?? {}) };
	const cookies: Record<string, string> = {};
	const headers: Record<string, string> = {};
	const token: Partial<Record<Actor, string>> = {
		shareSession: w.live.token,
		noShareSession: w.live.token,
		ownerNoShareSession: w.live.token,
		expired: w.expired.token,
		revoked: w.revoked.token,
		cardToken: w.card,
		rotatedToken: w.rotated,
		disabledCard: w.card,
		unknownToken: 'x'.repeat(43)
	};
	if (token[actor]) params.token = token[actor]!;
	if (actor === 'shareSession') cookies[SHARE_COOKIE] = createSessionValue(w.live.share);
	if (actor === 'disabledCard') await w.disableCard();
	if (actor === 'cron') headers.authorization = `Bearer ${CRON_SECRET}`;
	const userId = signedIn[actor];
	const user = userId
		? { id: userId, phone: Object.values(users).find((u) => u.id === userId)!.phoneNumber }
		: undefined;
	const form = entry.form ? await entry.form(w, actor) : undefined;
	const path = item.routeId.replace(/\[(\w+)\]/g, (_, name: string) => params[name] ?? name);
	return fakeEvent({
		user,
		params,
		cookies,
		headers,
		url: `http://localhost${path}`,
		...(form || item.isAction ? { formData: form ?? {}, method: 'POST' } : {}),
		...(item.key.endsWith(' POST') && !form ? { method: 'POST', formData: {} } : {})
	});
}

// --- the tests ----------------------------------------------------------------------------

let discovered: Discovered[] = [];

beforeAll(async () => {
	storageRoot = await mkdtemp(path.join(tmpdir(), 'carethread-rbac-'));
	storage.provider = new LocalDiskObjectStorageProvider(storageRoot);
	db = await createTestDb();
	discovered = await discover();
});

afterAll(async () => {
	await rm(storageRoot, { recursive: true, force: true });
});

describe('access matrix', () => {
	it('discovers the routes', () => {
		expect(discovered.length).toBeGreaterThan(50);
	});

	it('every discovered load, action and endpoint has a matrix entry (and no stale entries)', () => {
		const keys = new Set(discovered.map((item) => item.key));
		expect(discovered.map((item) => item.key).filter((key) => !(key in matrix))).toEqual([]);
		expect(Object.keys(matrix).filter((key) => !keys.has(key))).toEqual([]);
	});

	it('every entry covers every actor of its kind', () => {
		const app: Actor[] = ['owner', 'contributor', 'removed', 'otherOwner', 'signedOut'];
		const share: Actor[] = [
			'shareSession',
			'noShareSession',
			'ownerNoShareSession',
			'expired',
			'revoked'
		];
		const card: Actor[] = ['cardToken', 'rotatedToken', 'disabledCard', 'unknownToken'];
		for (const [key, value] of Object.entries(matrix))
			for (const entry of [value].flat()) {
				const actors = key.startsWith('/s/')
					? share
					: key.startsWith('/e/')
						? card
						: key.startsWith('/api/jobs/')
							? ['owner', 'contributor', 'removed', 'signedOut', 'cron']
							: app;
				expect(Object.keys(entry.expect).sort(), key).toEqual([...actors].sort());
			}
	});

	it('every actor gets the outcome the spec says, on every route', async () => {
		const mismatches: string[] = [];
		// Denials run first and the owner last, so allowed writes cannot disturb other cases.
		const order: Actor[] = [
			'signedOut',
			'removed',
			'otherOwner',
			'noShareSession',
			'ownerNoShareSession',
			'expired',
			'revoked',
			'rotatedToken',
			'unknownToken',
			'contributor',
			'cron',
			'shareSession',
			'cardToken',
			'disabledCard',
			'owner'
		];
		for (const item of discovered) {
			for (const entry of [matrix[item.key] ?? []].flat()) {
				const w = await world();
				for (const actor of order) {
					const expected = entry.expect[actor];
					if (expected === undefined) continue;
					const event = await eventFor(w, item, entry, actor);
					const got = await outcomeOf(() => item.run(event));
					const pass = expected === 'signin' ? got === 'signin' || got === 401 : got === expected;
					if (!pass) mismatches.push(`${item.key} as ${actor}: expected ${expected}, got ${got}`);
				}
			}
		}
		expect(mismatches).toEqual([]);
	}, 600_000);
});
