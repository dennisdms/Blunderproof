import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ depth: getSetting(db(), 'analysisDepth') });

export const actions: Actions = {
	depth: async ({ request }) => {
		const depth = Number((await request.formData()).get('depth'));
		if (!Number.isInteger(depth) || depth < 8 || depth > 40) {
			return fail(400, { depthError: 'Depth is a whole number from 8 to 40.' });
		}
		setSetting(db(), 'analysisDepth', depth);
		return { depthSaved: true };
	}
};
