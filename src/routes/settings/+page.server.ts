import { fail } from '@sveltejs/kit';
import { ENGINE_DEPTH, ENGINE_HASH, ENGINE_THREADS } from '$app/env/private';
import { enginePresets, installEngine, removeEngine } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { db } from '#lib/server/db/index.js';
import { dayOf } from '#lib/server/days.js';
import { disconnectApp, listApps } from '#lib/server/oauth.js';
import { getSetting, isDepth, setSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

/** A day as the page says it: `today`, `Dec 22`, or with its year when that's another. */
function sayDay(d: Date, now = new Date()) {
	if (dayOf(d) === dayOf(now)) return 'today';
	const year = d.getFullYear() === now.getFullYear() ? undefined : 'numeric';
	return d.toLocaleDateString('en', { month: 'short', day: 'numeric', year });
}

export const load: PageServerLoad = async () => {
	return {
		...(await enginePresets()),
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
		const result = await installEngine(id);
		if (result.error !== undefined) return fail(400, { id, error: result.error });
		return { id, installed: result.name };
	},
	delete: async ({ request }) => {
		await removeEngine(formText(await request.formData(), 'id'));
	},
	depth: async ({ request }) => {
		const depth = Number((await request.formData()).get('depth'));
		if (!isDepth(depth)) {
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
