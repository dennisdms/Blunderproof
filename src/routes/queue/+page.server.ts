import { analysisQueue, clearQueued, removeQueued } from '#lib/server/analyses.js';
import { listDatabases } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { nextSync, syncQueue } from '#lib/server/syncs.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const databases = listDatabases(db());
	const name = (id: string) => databases.find((d) => d.id === id)?.name ?? 'A deleted database';
	const { running, waiting } = syncQueue();
	return {
		analyses: analysisQueue(db()),
		syncs: {
			running: running && { id: running.id, name: name(running.id), ...running.progress },
			waiting: waiting.map((id) => ({ id, name: name(id) })),
			automatic: databases.filter((d) => d.autoSync).map((d) => ({ id: d.id, name: d.name })),
			next: nextSync()
		}
	};
};

export const actions: Actions = {
	remove: async ({ request }) => {
		removeQueued(db(), Number((await request.formData()).get('id')));
	},
	clear: () => {
		clearQueued(db());
	}
};
