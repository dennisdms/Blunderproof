import { error, json } from '@sveltejs/kit';
import { analyseGame } from '#lib/server/analyse.js';
import { listAnalyses } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { gameExists } from '#lib/server/games.js';
import type { RequestHandler } from './$types';

/** The game's analyses, one per engine, with the evals found so far. */
export const GET: RequestHandler = ({ params }) => json(listAnalyses(db(), params.id));

/** Analyses the game with an engine, replacing an earlier analysis with it. */
export const POST: RequestHandler = async ({ params, request }) => {
	if (!gameExists(db(), params.id)) error(404, 'Game not found');
	const { engine } = (await request.json()) as { engine?: string };
	const started = await analyseGame(db(), params.id, engine);
	if (started.error !== undefined) error(400, started.error);
	return json(started.analysis);
};
