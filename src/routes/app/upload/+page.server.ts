import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getServerEnv, isDemoMode } from '$lib/server/config/env';
import { getDocumentIntelligenceProvider } from '$lib/server/document-intelligence/provider';
import { AppError } from '$lib/server/errors';
import { hit } from '$lib/server/care/rate-limit';
import {
	createUploadedDocument,
	importSimulatedAbdm,
	loadSimulatedAbdmBundle,
	requireMyCircle
} from '$lib/server/care/documents';
import { processDocument } from '$lib/server/care/processing';

export const load = async (event) => {
	await requireMyCircle(event, 'document.upload');
	return {
		demoFallback: getDocumentIntelligenceProvider().name === 'unavailable' && isDemoMode(),
		abdmAvailable: Boolean(await loadSimulatedAbdmBundle())
	};
};

export const actions = {
	upload: async (event) => {
		const access = await requireMyCircle(event, 'document.upload');
		const db = getDb();
		const form = await event.request.formData();
		const files = form.getAll('pages').filter((value): value is File => value instanceof File);
		const source = form.get('source') === 'camera_scan' ? 'camera_scan' : 'caregiver_upload';
		const title = String(form.get('title') ?? '');
		if (!(await hit(db, `upload:${access.userId}`, 30, 3600)).allowed)
			return fail(429, { message: 'Too many uploads. Please wait a few minutes and try again.' });
		let created;
		try {
			created = await createUploadedDocument(db, access, { files, title, source });
		} catch (error) {
			if (error instanceof AppError) return fail(error.status, { message: error.safeMessage });
			throw error;
		}
		if (getServerEnv().PROCESS_INLINE === 'true') await processDocument(db, created.documentId);
		redirect(
			303,
			`/app/documents/${created.documentId}?uploaded=1${created.duplicateOf ? '&duplicate=1' : ''}`
		);
	},

	abdm: async (event) => {
		const access = await requireMyCircle(event, 'document.upload');
		const bundle = await loadSimulatedAbdmBundle();
		if (!bundle) return fail(404, { abdmMessage: 'unavailable' as const });
		try {
			return { abdm: await importSimulatedAbdm(getDb(), access, bundle) };
		} catch (error) {
			if (error instanceof AppError) return fail(error.status, { message: error.safeMessage });
			throw error;
		}
	}
};
