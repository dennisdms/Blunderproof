import { ENGINE_CATALOG, ENGINE_HASH, ENGINE_THREADS, ENGINES_DIR } from '$app/env/private';
import type { EngineRef } from '../study';
import type { AnalysisSetup } from './analyses';
import { loadCatalog } from './catalog';
import { findEngines, probeEngine } from './engines';

/** Installed engines that start, by the name the catalog gives them. */
export async function engineRefs(): Promise<EngineRef[]> {
	const catalog = loadCatalog(ENGINE_CATALOG);
	return (
		await Promise.all(
			findEngines(ENGINES_DIR).map(async (e) =>
				'name' in (await probeEngine(e))
					? [
							{
								id: e.id,
								name: catalog.presets.find((p) => p.id === e.id)?.name ?? e.name,
								kind: e.kind,
								ratings: e.ratings
							}
						]
					: []
			)
		)
	).flat();
}

/** Game analysis runs installed search engines with the server's engine settings. */
export const analysisSetup: AnalysisSetup = {
	engine: (id) => findEngines(ENGINES_DIR).find((e) => e.id === id && e.kind === 'search'),
	options: { threads: ENGINE_THREADS, hash: ENGINE_HASH }
};
