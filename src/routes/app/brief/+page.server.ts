import { fail } from '@sveltejs/kit';
import { asc, eq, min } from 'drizzle-orm';
import { buildEmergencyBrief } from '$lib/server/care/brief/build-brief';
import { requireOwnCircle } from '$lib/server/care/brief/circle';
import {
	isTranscriptionConfigured,
	latestVoiceNote,
	saveVoiceNote,
	toIstLocal,
	voiceNoteInput
} from '$lib/server/care/voice-notes';
import { getDb } from '$lib/server/db';
import { careLabResult, carePatient } from '$lib/server/db/schema/care';
import type { Actions, PageServerLoad } from './$types';

const MAX_PINS = 6;

async function testOptions(circleId: string) {
	return getDb()
		.select({ test: careLabResult.normalisedTest, label: min(careLabResult.testName) })
		.from(careLabResult)
		.where(eq(careLabResult.circleId, circleId))
		.groupBy(careLabResult.normalisedTest)
		.orderBy(asc(careLabResult.normalisedTest));
}

export const load: PageServerLoad = async (event) => {
	const { circleId } = await requireOwnCircle(event, 'brief.create');
	const db = getDb();
	const [brief, note, tests, [patient]] = await Promise.all([
		buildEmergencyBrief(db, circleId),
		latestVoiceNote(db, circleId),
		testOptions(circleId),
		db
			.select({ pinnedTests: carePatient.pinnedTests })
			.from(carePatient)
			.where(eq(carePatient.circleId, circleId))
			.limit(1)
	]);
	return {
		brief,
		note: note
			? {
					transcript: note.transcript ?? '',
					language: note.language === 'ta' ? ('ta' as const) : ('en' as const),
					lastSeenNormal: note.lastSeenNormalAt ? toIstLocal(note.lastSeenNormalAt) : '',
					savedAt: note.createdAt.toISOString()
				}
			: null,
		tests: tests.map((row) => ({ test: row.test, label: row.label ?? row.test })),
		pinned: patient?.pinnedTests ?? [],
		transcriptionConfigured: isTranscriptionConfigured()
	};
};

export const actions: Actions = {
	saveNote: async (event) => {
		const { circleId, userId } = await requireOwnCircle(event, 'brief.create');
		const form = await event.request.formData();
		const parsed = voiceNoteInput().safeParse({
			transcript: String(form.get('transcript') ?? ''),
			language: String(form.get('language') ?? 'en'),
			lastSeenNormal: String(form.get('lastSeenNormal') ?? '')
		});
		if (!parsed.success)
			return fail(400, { action: 'saveNote' as const, error: parsed.error.issues[0].message });
		await saveVoiceNote(
			getDb(),
			{ circleId, userId, requestId: event.locals.requestId },
			parsed.data
		);
		return { action: 'saveNote' as const, saved: true };
	},

	pinTests: async (event) => {
		const { circleId } = await requireOwnCircle(event, 'brief.create');
		const form = await event.request.formData();
		const chosen = [...new Set(form.getAll('test').map(String))];
		if (chosen.length > MAX_PINS)
			return fail(400, { action: 'pinTests' as const, error: `Pin at most ${MAX_PINS} tests.` });
		const known = new Set((await testOptions(circleId)).map((row) => row.test));
		if (chosen.some((test) => !known.has(test)))
			return fail(400, { action: 'pinTests' as const, error: 'Choose tests from the list.' });
		await getDb()
			.update(carePatient)
			.set({ pinnedTests: chosen })
			.where(eq(carePatient.circleId, circleId));
		return { action: 'pinTests' as const, saved: true };
	}
};
