import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Database } from '$lib/server/db';
import {
	careAuditEvent,
	careLabResult,
	carePatient,
	careVoiceNote
} from '$lib/server/db/schema/care';
import { SarvamJobError, transcribeAudioFile } from '$lib/server/integrations/sarvam';
import { toIstLocal } from '$lib/server/care/voice-notes';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import { addMember, createCircle, createUser } from '../helpers/factories';
import { actions, load } from '../../src/routes/app/brief/+page.server';
import { POST as transcribe } from '../../src/routes/app/brief/transcribe/+server';
import { POST as pdf } from '../../src/routes/app/brief/pdf/+server';

// No network: Sarvam is replaced by a mock.
vi.mock('$lib/server/integrations/sarvam', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/server/integrations/sarvam')>();
	return { ...actual, transcribeAudioFile: vi.fn() };
});

let db: Database;
let circleId: string;
let owner: { id: string };
let contributor: { id: string };
let outsider: { id: string };
let removed: { id: string };

beforeAll(async () => {
	db = await createTestDb();
	owner = await createUser(db);
	contributor = await createUser(db);
	outsider = await createUser(db);
	removed = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id;
	await addMember(db, circleId, contributor.id, 'contributor');
	await addMember(db, circleId, removed.id, 'contributor', 'removed');
	await db.insert(careLabResult).values([
		{
			circleId,
			testName: 'HbA1c',
			normalisedTest: 'hba1c',
			value: '8.2',
			sampleDate: '2026-09-02'
		},
		{
			circleId,
			testName: 'Sodium',
			normalisedTest: 'sodium',
			value: '136',
			sampleDate: '2026-09-02'
		}
	]);
});

// An hour ago, as the IST datetime-local value the form sends, and the instant it stands for.
const lastSeen = new Date(Math.floor((Date.now() - 3_600_000) / 60_000) * 60_000);
const lastSeenLocal = toIstLocal(lastSeen);
const lastSeenIso = lastSeen.toISOString();

const as = (user?: { id: string }, extra: Parameters<typeof fakeEvent>[0] = {}) =>
	fakeEvent({ user, url: 'http://localhost/app/brief', ...extra }) as never;

describe('/app/brief load', () => {
	it('gives the owner the brief, tests and note state', async () => {
		const data = (await load(as(owner))) as Exclude<Awaited<ReturnType<typeof load>>, void>;
		expect(data.brief.header.name).toBe('S. Raman (synthetic)');
		expect(data.tests.map((t: { test: string }) => t.test)).toEqual(['hba1c', 'sodium']);
		expect(data.note).toBeNull();
		expect(typeof data.transcriptionConfigured).toBe('boolean');
	});

	it('allows a contributor (brief.create)', async () => {
		await expect(load(as(contributor))).resolves.toBeTruthy();
	});

	it('returns 404 to non-members and removed members, 401 when signed out', async () => {
		await expect(load(as(outsider))).rejects.toMatchObject({ status: 404 });
		await expect(load(as(removed))).rejects.toMatchObject({ status: 404 });
		await expect(load(as())).rejects.toMatchObject({ status: 401 });
	});
});

describe('saveNote action', () => {
	const save = (user: { id: string } | undefined, formData: Record<string, string>) =>
		actions.saveNote(as(user, { formData }));

	it('refuses an empty note, a future time and an overlong note', async () => {
		expect(await save(owner, { transcript: ' ', lastSeenNormal: '' })).toMatchObject({
			status: 400
		});
		expect(
			await save(owner, { transcript: 'x', lastSeenNormal: '2999-01-01T10:00' })
		).toMatchObject({
			status: 400,
			data: { error: 'Last seen normal cannot be in the future.' }
		});
		expect(await save(owner, { transcript: 'x', lastSeenNormal: 'yesterday' })).toMatchObject({
			status: 400
		});
		expect(await save(owner, { transcript: 'a'.repeat(2001) })).toMatchObject({ status: 400 });
		expect(await db.select().from(careVoiceNote)).toHaveLength(0);
	});

	it('saves the note (contributor too), reads the time as IST, and the brief shows it', async () => {
		const result = await save(contributor, {
			transcript: 'Confused since 7 pm.',
			language: 'en',
			lastSeenNormal: lastSeenLocal
		});
		expect(result).toMatchObject({ saved: true });
		const [row] = await db.select().from(careVoiceNote);
		expect(row).toMatchObject({ transcript: 'Confused since 7 pm.', recordedBy: contributor.id });
		expect(row.lastSeenNormalAt?.toISOString()).toBe(lastSeenIso);
		const [audit] = await db
			.select()
			.from(careAuditEvent)
			.where(eq(careAuditEvent.eventType, 'voice_note.saved'));
		expect(JSON.stringify(audit.metadata)).not.toContain('Confused');

		const data = (await load(as(owner))) as Exclude<Awaited<ReturnType<typeof load>>, void>;
		expect(data.note).toMatchObject({
			transcript: 'Confused since 7 pm.',
			lastSeenNormal: lastSeenLocal
		});
		expect(data.brief.tonight.lines[0].text).toContain('Confused since 7 pm.');
		expect(data.brief.tonight.lastSeenNormalAt).toBe(lastSeenIso);
	});

	it('is refused for outsiders and signed-out users', async () => {
		await expect(save(outsider, { transcript: 'x' })).rejects.toMatchObject({ status: 404 });
		await expect(save(undefined, { transcript: 'x' })).rejects.toMatchObject({ status: 401 });
	});
});

describe('pinTests action', () => {
	const pin = (user: { id: string }, tests: string[]) => {
		const formData = new FormData();
		for (const test of tests) formData.append('test', test);
		return actions.pinTests(as(user, { formData }));
	};

	it('refuses unknown tests and more than six', async () => {
		expect(await pin(owner, ['hba1c', 'made_up'])).toMatchObject({ status: 400 });
		expect(await pin(owner, ['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toMatchObject({ status: 400 });
	});

	it('saves pinned tests', async () => {
		expect(await pin(owner, ['sodium'])).toMatchObject({ saved: true });
		const [patient] = await db.select().from(carePatient).where(eq(carePatient.circleId, circleId));
		expect(patient.pinnedTests).toEqual(['sodium']);
	});
});

describe('POST /app/brief/transcribe', () => {
	const audio = (type = 'audio/webm') => new File([new Uint8Array([1, 2, 3, 4])], 'note', { type });
	const post = (user: { id: string } | undefined, file: Blob = audio()) =>
		transcribe(
			fakeEvent({
				user,
				method: 'POST',
				url: 'http://localhost/app/brief/transcribe',
				formData: { audio: file, language: 'ta' }
			}) as never
		);

	it('returns the transcript from Sarvam (mocked) and asks for Tamil', async () => {
		vi.mocked(transcribeAudioFile).mockResolvedValueOnce({
			jobId: 'job',
			model: 'saaras:v4',
			mode: 'transcribe',
			output: { transcript: '  Since evening he is confused.  ' }
		});
		const response = await post(contributor);
		expect(await response.json()).toEqual({ transcript: 'Since evening he is confused.' });
		expect(vi.mocked(transcribeAudioFile).mock.calls[0][2]).toMatchObject({
			languageCode: 'ta-IN'
		});
	});

	it('says to type the note when no Sarvam key is set (503)', async () => {
		vi.mocked(transcribeAudioFile).mockRejectedValueOnce(
			new SarvamJobError('SARVAM_API_KEY is not set.', 'sarvam_not_configured')
		);
		await expect(post(owner)).rejects.toMatchObject({
			status: 503,
			body: { message: 'Voice transcription is not set up. Type the note instead.' }
		});
	});

	it('maps provider failures to a safe 502', async () => {
		vi.mocked(transcribeAudioFile).mockRejectedValueOnce(new Error('upstream detail'));
		await expect(post(owner)).rejects.toMatchObject({ status: 502 });
	});

	it('refuses unsupported audio and signed-out or non-member callers', async () => {
		await expect(post(owner, audio('text/plain'))).rejects.toMatchObject({ status: 400 });
		await expect(post(undefined)).rejects.toMatchObject({ status: 401 });
		await expect(post(outsider)).rejects.toMatchObject({ status: 404 });
	});
});

describe('POST /app/brief/pdf', () => {
	const post = (user: { id: string } | undefined, link = '') =>
		pdf(
			fakeEvent({
				user,
				method: 'POST',
				url: 'http://localhost/app/brief/pdf',
				formData: { link }
			}) as never
		);

	it('returns a one-page PDF, with or without a share-link QR', async () => {
		for (const link of ['', 'http://localhost/s/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG']) {
			const response = await post(contributor, link);
			expect(response.headers.get('content-type')).toBe('application/pdf');
			const bytes = new Uint8Array(await response.arrayBuffer());
			expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
		}
	});

	it('refuses links that are not this app’s share links', async () => {
		await expect(post(owner, 'https://evil.example/s/abcdefghijklmnopqrstu')).rejects.toMatchObject(
			{
				status: 400
			}
		);
		await expect(post(owner, 'http://localhost/app/brief')).rejects.toMatchObject({ status: 400 });
	});

	it('requires a signed-in member', async () => {
		await expect(post(undefined)).rejects.toMatchObject({ status: 401 });
		await expect(post(outsider)).rejects.toMatchObject({ status: 404 });
	});
});
