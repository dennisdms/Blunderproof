import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { searchEngines } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { addDatabase, likelyMine } from '#lib/server/new-database.js';
import { source, SOURCES } from '#lib/server/sources/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	sources: SOURCES.map((id) => ({ id, name: source(id).name })),
	/** The first database is most likely your own. */
	mine: likelyMine(db()),
	searchers: await searchEngines()
});

export const actions: Actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		const username = formText(data, 'username');
		const on = (field: string) => data.get(field) === 'on';
		const added = await addDatabase(db(), {
			username,
			source: data.get('source'),
			mine: on('mine'),
			autoSync: on('autoSync'),
			autoAnalyze: on('autoAnalyze'),
			autoReview: on('autoReview'),
			engine: formText(data, 'engine')
		});
		if (added.error !== undefined) return fail(400, { username, error: added.error });
		redirect(303, `/databases/${added.id}`);
	}
};
