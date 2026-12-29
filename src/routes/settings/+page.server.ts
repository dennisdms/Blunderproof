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
import { dayOf } from '#lib/server/days.js';
import { disconnectApp, listApps } from '#lib/server/oauth.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

/** A day as the page says it: `today`, `Dec 22`, or with its year when that's another. */
function sayDay(d: Date, now = new Date()) {
	if (dayOf(d) === dayOf(now)) return 'today';
	const year = d.getFullYear() === now.getFullYear() ? undefined : 'numeric';
	return d.toLocaleDateString('en', { month: 'short', day: 'numeric', year });
}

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
		mcp: {
			on: getSetting(db(), 'mcp'),
			apps: listApps(db()).map(({ id, name, lastUsedAt }) => ({
				id,
				name,
				used: lastUsedAt && sayDay(lastUsedAt)
			}))
		}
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
	theme: async ({ request }) => {
		setSetting(db(), 'boardCoordinates', (await request.formData()).has('coordinates'));
	},
	/** Turned off, connected apps stay in the list, to work again once it's back on. */
	mcp: async ({ request }) => {
		setSetting(db(), 'mcp', (await request.formData()).has('on'));
	},
	disconnect: async ({ request }) => {
		disconnectApp(db(), Number(formText(await request.formData(), 'id')));
	}
};
