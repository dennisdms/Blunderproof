import { db } from '#lib/server/db/index.js';
import { passDeck } from '#lib/server/decks.js';
import { formText } from '#lib/server/form.js';
import { home } from '#lib/server/home.js';
import { pass } from '#lib/server/reviews.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const now = new Date();
	return { ...home(db(), now), hour: now.getHours() };
};

export const actions: Actions = {
	pass: async ({ request }) => {
		pass(db(), formText(await request.formData(), 'id'));
	},
	passDeck: async ({ request }) => {
		passDeck(db(), formText(await request.formData(), 'id'));
	}
};
