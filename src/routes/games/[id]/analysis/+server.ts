import { error, json } from '@sveltejs/kit';
import { listAnalyses, startAnalysis } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { analysisSetup, engineRefs } from '#lib/server/engine-refs.js';
import { gameExists } from '#lib/server/games.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

/** The game's analyses, one per engine, with the evals found so far. */
export const GET: RequestHandler = ({ params }) => json(listAnalyses(db(), params.id));

/** Analyses the game with an engine, replacing an earlier analysis with it. */
export const POST: RequestHandler = async ({ params, request }) => {
	if (!gameExists(db(), params.id)) error(404, 'Game not found');
	const { engine: id } = (await request.json()) as { engine?: string };
	const engine = (await engineRefs()).find((e) => e.id === id && e.kind === 'search');
	if (!engine) error(400, 'Pick an installed engine that evaluates positions.');
	setSetting(db(), 'analysisEngine', engine.id);
	const row = startAnalysis(
		db(),
		analysisSetup,
		params.id,
		engine,
		getSetting(db(), 'analysisDepth')
	);
	return json(row);
};
