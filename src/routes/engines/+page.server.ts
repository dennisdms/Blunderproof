import { fail } from '@sveltejs/kit';
import { ENGINE_DEPTH, ENGINE_HASH, ENGINE_THREADS, ENGINES_DIR } from '$app/env/private';
import {
	deleteEngine,
	describeBuild,
	findEngines,
	installEngine,
	probeEngine,
	serverBuild
} from '#lib/server/engines.js';
import { formText } from '#lib/server/form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const build = serverBuild();
	return {
		engines: await Promise.all(
			findEngines(ENGINES_DIR).map(async (e) => ({ id: e.id, ...(await probeEngine(e)) }))
		),
		server: { ...build, label: describeBuild(build) },
		settings: { threads: ENGINE_THREADS, hash: ENGINE_HASH, depth: ENGINE_DEPTH }
	};
};

export const actions: Actions = {
	add: async ({ request }) => {
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { error: 'Choose the engine you downloaded.' });
		}
		const added = await installEngine(ENGINES_DIR, Buffer.from(await file.arrayBuffer()));
		if ('error' in added) return fail(400, { error: added.error });
		return { added: added.engine };
	},
	delete: async ({ request }) => {
		await deleteEngine(ENGINES_DIR, formText(await request.formData(), 'id'));
	}
};
