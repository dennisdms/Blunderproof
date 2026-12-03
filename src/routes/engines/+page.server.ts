import { resolve } from 'node:path';
import { ENGINE_DEPTH, ENGINE_HASH, ENGINE_THREADS, ENGINES_DIR } from '$app/env/private';
import { findEngines, probeEngine } from '#lib/server/engines.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	engines: await Promise.all(
		findEngines(ENGINES_DIR).map(async (e) => ({ id: e.id, ...(await probeEngine(e)) }))
	),
	dir: resolve(ENGINES_DIR),
	settings: { threads: ENGINE_THREADS, hash: ENGINE_HASH, depth: ENGINE_DEPTH }
});
