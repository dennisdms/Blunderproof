import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { addEngine, deleteEngine, listEngines } from '#lib/server/engines.js';
import { formText } from '#lib/server/form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ engines: listEngines(db()) });

export const actions: Actions = {
	add: async ({ request }) => {
		const data = await request.formData();
		const name = formText(data, 'name');
		if (!name) return fail(400, { error: 'Give the engine a name.' });
		const uploads = data.getAll('files').filter((f) => f instanceof File && f.size > 0) as File[];
		const files = await Promise.all(
			uploads.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) }))
		);
		const added = addEngine(db(), name, files);
		if ('error' in added) return fail(400, { error: added.error });
		return { added: added.engine.name };
	},
	delete: async ({ request }) => {
		deleteEngine(db(), formText(await request.formData(), 'id'));
	}
};
