import { can } from '$lib/server/care/capabilities';
import { actionFailure, requireOwnCircle } from '$lib/server/care/home';
import { loadMedicines, setMedicationStatus } from '$lib/server/care/medications';
import { getDb } from '$lib/server/db';

export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	return {
		medicines: await loadMedicines(db, access.circleId),
		canEdit: can(access.role, 'medication.edit')
	};
};

export const actions = {
	setStatus: async (event) => {
		const db = getDb();
		const access = await requireOwnCircle(db, event, 'medication.edit');
		const form = await event.request.formData();
		try {
			const result = await setMedicationStatus(
				db,
				access,
				{ medicationId: form.get('medicationId'), status: form.get('status') },
				event.locals.requestId
			);
			return { saved: result.id };
		} catch (value) {
			return actionFailure(value);
		}
	}
};
