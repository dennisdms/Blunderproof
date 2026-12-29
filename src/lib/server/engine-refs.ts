import { ENGINE_CATALOG, ENGINE_HASH, ENGINE_THREADS, ENGINES_DIR } from '$app/env/private';
import type { EngineRef } from '../study';
import type { AnalysisSetup } from './analyses';
import { describePlatform, loadCatalog, serverPlatform } from './catalog';
import {
	availability,
	deleteEngine,
	downloadSize,
	findEngines,
	installPreset,
	isInstalling,
	probeEngine
} from './engines';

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

/** Installed engines that evaluate positions, as analysis needs. */
export const searchEngines = async () => (await engineRefs()).filter((e) => e.kind === 'search');

export const searchEngine = async (id: string | null | undefined) =>
	(await searchEngines()).find((e) => e.id === id);

/** The engine to analyse with when none is picked: the first installed of `usual`, else any. */
export async function usualEngine(...usual: (string | null | undefined)[]) {
	const engines = await searchEngines();
	return usual.map((id) => engines.find((e) => e.id === id)).find(Boolean) ?? engines[0];
}

/** The engines on offer, with whether each is installed and runs, and the system they'd run on. */
export async function enginePresets() {
	const catalog = loadCatalog(ENGINE_CATALOG);
	const platform = serverPlatform();
	const installed = new Map(
		await Promise.all(
			findEngines(ENGINES_DIR).map(async (e) => [e.id, await probeEngine(e)] as const)
		)
	);
	return {
		presets: catalog.presets.map((p) => {
			const available = availability(p, catalog, platform);
			const probe = installed.get(p.id);
			return {
				id: p.id,
				name: p.name,
				family: p.family,
				about: p.about,
				size: downloadSize(p, catalog, platform),
				unavailable: available.ok ? undefined : available.reason,
				installed: Boolean(probe),
				broken: probe && 'error' in probe ? probe.error : undefined,
				installing: isInstalling(p.id)
			};
		}),
		system: describePlatform(platform)
	};
}

/** Installs an engine on offer; its name, or why it couldn't be. */
export async function installEngine(
	id: string
): Promise<{ name: string; error?: undefined } | { error: string }> {
	const catalog = loadCatalog(ENGINE_CATALOG);
	const preset = catalog.presets.find((p) => p.id === id);
	if (!preset) return { error: 'There’s no such engine to install.' };
	const result = await installPreset(ENGINES_DIR, preset, catalog, serverPlatform());
	return 'error' in result ? result : { name: preset.name };
}

export const removeEngine = (id: string) => deleteEngine(ENGINES_DIR, id);
