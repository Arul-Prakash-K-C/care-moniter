import { redirect } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { LANG_COOKIE } from '$lib/i18n';
import { requireRecentVerification } from '$lib/server/auth';
import { requireCircleAccess } from '$lib/server/care/access';
import { currentCircleId, formValues, runFormAction } from '$lib/server/care/circles';
import { deleteCircle } from '$lib/server/care/delete';
import { getDb } from '$lib/server/db';
import { AppError } from '$lib/server/errors';

export const load = async (event) => {
	const db = getDb();
	const access = await requireCircleAccess(event, await currentCircleId(db, event), 'record.view');
	return { circleId: access.circleId, canManageData: access.role === 'owner' };
};

export const actions = {
	language: (event) =>
		runFormAction(async () => {
			const db = getDb();
			await requireCircleAccess(event, await currentCircleId(db, event), 'record.view');
			const { lang } = await formValues(event.request);
			if (lang !== 'en' && lang !== 'ta')
				throw new AppError('VALIDATION_ERROR', 'Choose English or Tamil.');
			event.cookies.set(LANG_COOKIE, lang, {
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				secure: !dev,
				maxAge: 60 * 60 * 24 * 365
			});
			return { languageSaved: true as const };
		}),
	delete: (event) =>
		runFormAction(async () => {
			const db = getDb();
			const access = await requireCircleAccess(
				event,
				await currentCircleId(db, event),
				'data.delete'
			);
			const { confirm } = await formValues(event.request);
			if (confirm?.trim() !== 'DELETE')
				throw new AppError('VALIDATION_ERROR', 'Type DELETE to confirm.');
			requireRecentVerification(event);
			await deleteCircle(db, {
				circleId: access.circleId,
				actorId: access.userId,
				requestId: event.locals.requestId
			});
			redirect(303, '/app/onboarding');
		})
};
