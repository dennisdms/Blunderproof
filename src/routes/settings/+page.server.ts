import { fail } from '@sveltejs/kit';
import {
	ENGINE_CATALOG,
	ENGINE_DEPTH,
	ENGINE_HASH,
	ENGINE_THREADS,
	ENGINES_DIR
} from '$app/env/private';
import { describePlatform, loadCatalog, serverPlatform } from '#lib/server/catalog.js';
import {
	availability,
	deleteEngine,
	downloadSize,
	findEngines,
	installPreset,
	isInstalling,
	probeEngine
} from '#lib/server/engines.js';
import { formText } from '#lib/server/form.js';
import { db } from '#lib/server/db/index.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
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
		system: describePlatform(platform),
		settings: { threads: ENGINE_THREADS, hash: ENGINE_HASH, depth: ENGINE_DEPTH },
		depth: getSetting(db(), 'analysisDepth'),
		puzzlesPerDay: getSetting(db(), 'puzzlesPerDay')
	};
};

export const actions: Actions = {
	install: async ({ request }) => {
		const id = formText(await request.formData(), 'id');
		const catalog = loadCatalog(ENGINE_CATALOG);
		const preset = catalog.presets.find((p) => p.id === id);
		if (!preset) return fail(404, { id, error: 'There’s no such engine to install.' });
		const result = await installPreset(ENGINES_DIR, preset, catalog, serverPlatform());
		if ('error' in result) return fail(400, { id, error: result.error });
		return { id, installed: preset.name };
	},
	delete: async ({ request }) => {
		await deleteEngine(ENGINES_DIR, formText(await request.formData(), 'id'));
	},
	depth: async ({ request }) => {
		const depth = Number((await request.formData()).get('depth'));
		if (!Number.isInteger(depth) || depth < 8 || depth > 40) {
			return fail(400, { depthError: 'Depth is a whole number from 8 to 40.' });
		}
		setSetting(db(), 'analysisDepth', depth);
		return { depthSaved: true };
	},
	puzzles: async ({ request }) => {
		const n = Number((await request.formData()).get('perDay'));
		if (!Number.isInteger(n) || n < 0 || n > 500) {
			return fail(400, { puzzlesError: 'New puzzles a day is a whole number from 0 to 500.' });
		}
		setSetting(db(), 'puzzlesPerDay', n);
		return { puzzlesSaved: true };
	}
};
