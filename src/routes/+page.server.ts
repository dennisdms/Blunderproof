import { db } from '#lib/server/db/index.js';
import { formText } from '#lib/server/form.js';
import { home } from '#lib/server/home.js';
import { archive } from '#lib/server/reviews.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const now = new Date();
	return { ...home(db(), now), hour: now.getHours() };
};

export const actions: Actions = {
	archive: async ({ request }) => {
		archive(db(), formText(await request.formData(), 'id'));
	}
};
