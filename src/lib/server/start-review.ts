import type { Color } from 'chessops/types';
import { listAnalyses, prepareReviews, startAnalysis } from './analyses';
import { getDatabase, hasGame } from './databases';
import type { Db } from './db/open';
import { analysisSetup, searchEngines } from './engine-refs';
import { getGame, playerSide } from './games';
import { requestReview, reviewOfGame } from './reviews';
import { getSetting } from './settings';

/**
 * Reviews a game by hand: with an analysis it has, else once one with the engine picked is done.
 * A game with a review keeps it. Answers with the review to go to once it's ready, or why it
 * can't be reviewed; with neither, it's being prepared.
 */
async function startReview(
	db: Db,
	r: { gameId: string; databaseId: string; side: Color; engine: string }
): Promise<{ id?: string; error?: string }> {
	const engines = await searchEngines();
	const had = reviewOfGame(db, r.gameId);
	if (had && had.status !== 'waiting') return { id: had.id };
	const analyses = listAnalyses(db, r.gameId);
	const done =
		analyses.find((a) => a.engineId === r.engine && a.status === 'done') ??
		analyses.find((a) => a.status === 'done');
	const engineId = had?.engineId ?? done?.engineId ?? r.engine;
	const status = analyses.find((a) => a.engineId === engineId)?.status;
	const engine = engines.find((e) => e.id === engineId);
	const analysed = status === 'done' || status === 'queued' || status === 'running';
	if (!analysed && !engine) return { error: 'Install an engine to analyse the game first.' };
	requestReview(db, {
		gameId: r.gameId,
		databaseId: r.databaseId,
		engineId,
		side: r.side,
		manual: true
	});
	// With the analysis done, its lines are worked out next; else the analysis comes first.
	if (status === 'done') prepareReviews(db, analysisSetup);
	else if (!analysed)
		startAnalysis(db, analysisSetup, r.gameId, engine!, getSetting(db, 'analysisDepth'));
	return {};
}

/** Reviews one of a database's games, as its player; undefined if it doesn't have the game. */
export async function reviewGame(db: Db, databaseId: string, gameId: string, engine: string) {
	const database = getDatabase(db, databaseId);
	if (!database || !hasGame(db, database.id, gameId)) return undefined;
	const side = playerSide(getGame(db, gameId, database.username)!, database.username);
	return startReview(db, { gameId, databaseId, side, engine });
}
