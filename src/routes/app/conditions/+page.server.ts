import { can } from '$lib/server/care/capabilities';
import {
	addAllergy,
	confirmNoKnownAllergies,
	loadConditionsAndAllergies
} from '$lib/server/care/conditions';
import { actionFailure, requireOwnCircle } from '$lib/server/care/home';
import { getDb } from '$lib/server/db';

// Adding an allergy and confirming "no known allergies" change what the brief says, so they need
// `fact.verify` (owner only), like confirming an extracted fact.
export const load = async (event) => {
	const db = getDb();
	const access = await requireOwnCircle(db, event, 'record.view');
	return {
		...(await loadConditionsAndAllergies(db, access.circleId)),
		canEdit: can(access.role, 'fact.verify')
	};
};

export const actions = {
	addAllergy: async (event) => {
		const db = getDb();
		const access = await requireOwnCircle(db, event, 'fact.verify');
		const form = await event.request.formData();
		const input = {
			substance: form.get('substance') ?? undefined,
			reaction: form.get('reaction') ?? undefined
		};
		try {
			await addAllergy(db, access, input, event.locals.requestId);
			return { added: true };
		} catch (value) {
			return actionFailure(value);
		}
	},
	confirmNoKnownAllergies: async (event) => {
		const db = getDb();
		const access = await requireOwnCircle(db, event, 'fact.verify');
		try {
			await confirmNoKnownAllergies(db, access, event.locals.requestId);
			return { confirmed: true };
		} catch (value) {
			return actionFailure(value);
		}
	}
};
