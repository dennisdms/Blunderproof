import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { searchEngines } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { addDatabase, likelyMine } from '#lib/server/new-database.js';
import { source, SOURCES } from '#lib/server/sources/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	sources: SOURCES.map((id) => ({
		id,
		name: source(id).name,
		timeClasses: source(id).timeClasses
	})),
	/** The first database is most likely your own. */
	mine: likelyMine(db()),
	searchers: await searchEngines()
});

export const actions: Actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		const values = {
			username: formText(data, 'username'),
			name: formText(data, 'name'),
			since: formText(data, 'since'),
			until: formText(data, 'until')
		};
		const on = (field: string) => data.get(field) === 'on';
		const added = await addDatabase(db(), {
			...values,
			source: data.get('source'),
			mine: on('mine'),
			timeClasses: data.getAll('timeClasses'),
			autoSync: on('autoSync'),
			autoAnalyze: on('autoAnalyze'),
			autoReview: on('autoReview'),
			engine: formText(data, 'engine')
		});
		if (added.error !== undefined) return fail(400, { ...values, error: added.error });
		redirect(303, `/databases/${added.id}`);
	}
};
