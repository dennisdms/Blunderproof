import { clearQueued, removeQueued } from '#lib/server/analyses.js';
import { listDatabases } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { serverQueue } from '#lib/server/queue.js';
import { source } from '#lib/server/sources/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	databases: listDatabases(db()).map((d) => ({ ...d, sourceName: source(d.source).name })),
	queue: serverQueue(db())
});

export const actions: Actions = {
	removeQueued: async ({ request }) => {
		removeQueued(db(), Number((await request.formData()).get('id')));
	},
	clearQueued: () => {
		clearQueued(db());
	}
};
