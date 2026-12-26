import { filterFrom } from '#lib/game-filter.js';
import { withBoards } from '#lib/server/database-stats.js';
import { db } from '#lib/server/db/index.js';
import { formText } from '#lib/server/form.js';
import { deleteReview, listReviewed } from '#lib/server/reviews.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const filter = {
		...filterFrom(url.searchParams),
		text: url.searchParams.get('q')?.trim() || undefined
	};
	return { reviews: withBoards(db(), listReviewed(db(), filter)), filter };
};

export const actions: Actions = {
	deleteReview: async ({ request }) => {
		deleteReview(db(), formText(await request.formData(), 'id'));
	}
};
