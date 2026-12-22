import { error, fail, redirect } from '@sveltejs/kit';
import { analyseAll, setAutomaticAnalysis } from '#lib/server/auto-analysis.js';
import { removeQueued } from '#lib/server/analyses.js';
import { deleteDatabase, getDatabase, setAutoSync } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { databaseQueue } from '#lib/server/queue.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { listGames, PAGE_SIZE } from '#lib/server/games.js';
import { source } from '#lib/server/sources/index.js';
import { nextSync, requestSync, syncStatus } from '#lib/server/syncs.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'Database not found');
	const opponent = url.searchParams.get('opponent')?.trim() ?? '';
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const { games, total } = listGames(db(), database.id, database.username, {
		opponent,
		page,
		engine: database.analysisEngine
	});
	const searchers = (await engineRefs()).filter((e) => e.kind === 'search');
	return {
		database: { ...database, sourceName: source(database.source).name },
		games,
		total,
		page,
		pages: Math.ceil(total / PAGE_SIZE),
		opponent,
		sync: syncStatus(database.id),
		searchers,
		/** Analysing new games with an engine that isn't installed any more. */
		engineMissing:
			(database.autoAnalyze || database.autoReview) &&
			!searchers.some((e) => e.id === database.analysisEngine),
		queue: databaseQueue(db(), database.id),
		nextSync: database.autoSync ? nextSync() : undefined
	};
};

export const actions: Actions = {
	removeQueued: async ({ request }) => {
		removeQueued(db(), Number((await request.formData()).get('id')));
	},
	automation: async ({ params, request }) => {
		const data = await request.formData();
		const engine = formText(data, 'engine');
		const analyze = data.get('autoAnalyze') === 'on';
		const review = data.get('autoReview') === 'on';
		if (
			(analyze || review) &&
			!(await engineRefs()).some((e) => e.id === engine && e.kind === 'search')
		) {
			return fail(400, { analyzeError: 'Pick an installed engine.' });
		}
		setAutomaticAnalysis(db(), params.id, { analyze, review, engine });
	},
	analyzeAll: async ({ params, request }) => {
		const id = formText(await request.formData(), 'engine');
		const engine = (await engineRefs()).find((e) => e.id === id && e.kind === 'search');
		if (!engine) return fail(400, { analyzeError: 'Pick an installed engine.' });
		analyseAll(db(), params.id, engine);
	},
	autoSync: async ({ params, request }) => {
		const on = (await request.formData()).get('autoSync') === 'on';
		setAutoSync(db(), params.id, on);
		if (on) requestSync(db(), params.id);
	},
	delete: ({ params }) => {
		deleteDatabase(db(), params.id);
		redirect(303, '/databases');
	}
};
