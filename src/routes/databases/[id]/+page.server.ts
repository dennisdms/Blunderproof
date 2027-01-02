import { error, fail, redirect } from '@sveltejs/kit';
import { STATS_RANGES } from '#lib/accuracy.js';
import { filterFrom } from '#lib/game-filter.js';
import { analyseAll, gamesToAnalyse, setAutomaticAnalysis } from '#lib/server/auto-analysis.js';
import {
	accuracyOver,
	activityOver,
	finalPositions,
	numbersOf,
	openingsOf,
	ratingsOver,
	resultsOf,
	withBoards
} from '#lib/server/database-stats.js';
import { inShort, tacticsOver } from '#lib/server/database-tactics.js';
import { deleteDatabase, getDatabase, setMine } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { databaseAnalysing } from '#lib/server/queue.js';
import { searchEngines } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { listGames, speedsOf } from '#lib/server/games.js';
import { getSetting } from '#lib/server/settings.js';
import { source } from '#lib/server/sources/index.js';
import { deleteReview, listReviewed } from '#lib/server/reviews.js';
import { reviewGame } from '#lib/server/start-review.js';
import { nextSync, setAutomaticSync, syncStatus } from '#lib/server/syncs.js';
import type { Actions, PageServerLoad } from './$types';

/** The most pages of games listed at once, whatever the address asks for. */
const MAX_PAGES = 1000;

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
	/** How many pages of games are listed: one more each time you near the end of them. */
	const asked = Math.trunc(Number(url.searchParams.get('pages'))) || 1;
	const pages = Math.min(MAX_PAGES, Math.max(1, asked));
	/** What the games and reviews listed are narrowed to, besides the time control. */
	const found = {
		result: filterFrom(url.searchParams).result,
		text: url.searchParams.get('q')?.trim() || undefined
	};
	const { games, total } = listGames(db(), database.id, database.username, {
		pages,
		controls: time?.controls,
		result: found.result,
		opponent: found.text,
		engine: database.analysisEngine
	});
	const boards = finalPositions(
		db(),
		games.map((g) => g.id)
	);
	const searchers = await searchEngines();
	const usual = [database.analysisEngine, getSetting(db(), 'analysisEngine')];
	return {
		database: { ...database, sourceName: source(database.source).name },
		games: games.map((g) => ({ ...g, ...boards.get(g.id)! })),
		found,
		overview:
			view === 'overview'
				? {
						ratings: ratingsOver(db(), database.id, database.username),
						results: resultsOf(db(), database.id, database.username, time?.controls)
					}
				: undefined,
		/** The finished reviews of its games, when they're listed in place of the games. */
		reviews:
			view === 'overview' && url.searchParams.get('list') === 'reviews'
				? {
						list: withBoards(
							db(),
							listReviewed(db(), { ...found, databaseId: database.id, timeClass: time?.speed })
						)
					}
				: undefined,
		stats:
			view === 'stats'
				? {
						range,
						activity: activityOver(db(), database.id, time?.controls),
						numbers: numbersOf(db(), database.id, database.username, range, time?.controls),
						accuracy: accuracyOver(db(), database.id, database.username, range, time?.controls),
						tactics: inShort(
							tacticsOver(db(), database.id, database.username, range, time?.controls)
						),
						openings: openingsOf(db(), database.id, database.username, range, time?.controls)
					}
				: undefined,
		speeds: speeds.map((s) => s.speed),
		time: time?.speed,
		total,
		pages,
		/** Older games are left to list. */
		more: games.length < total && pages < MAX_PAGES,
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
		const { error: analyzeError } = await setAutomaticAnalysis(db(), params.id, {
			analyze,
			review,
			engine
		});
		if (analyzeError) return fail(400, { analyzeError });
	},
	analyzeAll: async ({ params, request }) => {
		const engine = formText(await request.formData(), 'engine');
		const { error: analyzeError } = await analyseAll(db(), params.id, engine);
		if (analyzeError) return fail(400, { analyzeError });
	},
	/** Reviews one of the games, or goes to the review it has. */
	review: async ({ params, request }) => {
		const data = await request.formData();
		const engine = formText(data, 'engine');
		const started = await reviewGame(db(), params.id, formText(data, 'game'), engine);
		if (!started) error(404, 'Game not found');
		if (started.id) redirect(303, `/review/${started.id}`);
		if (started.error) return fail(400, { reviewError: started.error });
	},
	deleteReview: async ({ request }) => {
		deleteReview(db(), formText(await request.formData(), 'id'));
	},
	mine: async ({ params, request }) => {
		setMine(db(), params.id, (await request.formData()).get('mine') === 'on');
	},
	autoSync: async ({ params, request }) => {
		const on = (await request.formData()).get('autoSync') === 'on';
		setAutomaticSync(db(), params.id, on);
	},
	delete: ({ params }) => {
		deleteDatabase(db(), params.id);
		redirect(303, '/databases');
	}
};
