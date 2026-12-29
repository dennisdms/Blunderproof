import { error, fail, redirect } from '@sveltejs/kit';
import { STATS_RANGES } from '#lib/accuracy.js';
import { analyseAll, gamesToAnalyse, setAutomaticAnalysis } from '#lib/server/auto-analysis.js';
import {
	accuracyOver,
	activityOver,
	finalPositions,
	numbersOf,
	openingsOf,
	ratingsOver,
	resultsOf
} from '#lib/server/database-stats.js';
import {
	deleteDatabase,
	getDatabase,
	hasGame,
	setAutoSync,
	setMine
} from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { databaseAnalysing } from '#lib/server/queue.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { getGame, listGames, PAGE_SIZE, playerSide, speedsOf } from '#lib/server/games.js';
import { getSetting } from '#lib/server/settings.js';
import { source } from '#lib/server/sources/index.js';
import { startReview } from '#lib/server/start-review.js';
import { nextSync, requestSync, syncStatus } from '#lib/server/syncs.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	// Read along with the database: a sync finishing any later still shows as running, so the page
	// checks on it and loads what it brought in.
	const sync = syncStatus(params.id);
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'Database not found');
	const view = url.searchParams.get('view') === 'stats' ? 'stats' : 'overview';
	const range = STATS_RANGES.find((r) => r.id === url.searchParams.get('range'))?.id ?? 'all';
	const speeds = speedsOf(db(), database.id);
	/** The speed the whole page keeps to, if one is picked. */
	const time = speeds.find((s) => s.speed === url.searchParams.get('time'));
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const { games, total } = listGames(db(), database.id, database.username, {
		page,
		controls: time?.controls,
		engine: database.analysisEngine
	});
	const boards = finalPositions(
		db(),
		games.map((g) => g.id)
	);
	const searchers = (await engineRefs()).filter((e) => e.kind === 'search');
	const usual = [database.analysisEngine, getSetting(db(), 'analysisEngine')];
	return {
		database: { ...database, sourceName: source(database.source).name },
		games: games.map((g) => ({ ...g, ...boards.get(g.id)! })),
		overview:
			view === 'overview'
				? {
						ratings: ratingsOver(db(), database.id, database.username),
						results: resultsOf(db(), database.id, database.username, time?.controls)
					}
				: undefined,
		stats:
			view === 'stats'
				? {
						range,
						activity: activityOver(db(), database.id, time?.controls),
						numbers: numbersOf(db(), database.id, database.username, range, time?.controls),
						accuracy: accuracyOver(db(), database.id, database.username, range, time?.controls),
						openings: openingsOf(db(), database.id, database.username, range, time?.controls)
					}
				: undefined,
		speeds: speeds.map((s) => s.speed),
		time: time?.speed,
		total,
		page,
		pages: Math.ceil(total / PAGE_SIZE),
		sync,
		searchers,
		/** How many games each engine has left to analyse. */
		toAnalyse: Object.fromEntries(
			searchers.map((e) => [e.id, gamesToAnalyse(db(), database.id, e.id)])
		),
		/** The engine a review asked for here analyses with, when the game isn't analysed yet. */
		reviewEngine: (
			usual.map((id) => searchers.find((e) => e.id === id)).find(Boolean) ?? searchers[0]
		)?.id,
		/** Analysing new games with an engine that isn't installed any more. */
		engineMissing:
			(database.autoAnalyze || database.autoReview) &&
			!searchers.some((e) => e.id === database.analysisEngine),
		/** Analyses or reviews of its games are under way. */
		working:
			databaseAnalysing(db(), database.id) || games.some((g) => g.review?.status === 'preparing'),
		nextSync: database.autoSync ? nextSync() : undefined
	};
};

export const actions: Actions = {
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
	/** Reviews one of the games, or goes to the review it has. */
	review: async ({ params, request }) => {
		const data = await request.formData();
		const gameId = formText(data, 'game');
		const database = getDatabase(db(), params.id);
		if (!database || !hasGame(db(), database.id, gameId)) error(404, 'Game not found');
		const { id, error: reviewError } = await startReview(db(), {
			gameId,
			databaseId: database.id,
			side: playerSide(getGame(db(), gameId, database.username)!, database.username),
			engine: formText(data, 'engine')
		});
		if (id) redirect(303, `/review/${id}`);
		if (reviewError) return fail(400, { reviewError });
	},
	mine: async ({ params, request }) => {
		setMine(db(), params.id, (await request.formData()).get('mine') === 'on');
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
