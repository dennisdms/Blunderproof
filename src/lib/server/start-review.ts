import type { Color } from 'chessops/types';
import { listAnalyses, prepareReviews, startAnalysis } from './analyses';
import type { Db } from './db/open';
import { analysisSetup, engineRefs } from './engine-refs';
import { requestReview, reviewOfGame } from './reviews';
import { getSetting } from './settings';

/**
 * Reviews a game by hand: with an analysis it has, else once one with the engine picked is done.
 * A game with a review keeps it. Answers with the review to go to once it's ready, or why it
 * can't be reviewed; with neither, it's being prepared.
 */
export async function startReview(
	db: Db,
	r: { gameId: string; databaseId: string; side: Color; engine: string }
): Promise<{ id?: string; error?: string }> {
	const engines = (await engineRefs()).filter((e) => e.kind === 'search');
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
