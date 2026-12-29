import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import type { PositionEval } from '../review';
import { evaluate, startAnalysis } from './analyses';
import type { Db } from './db/open';
import type { AnalysisRow } from './db/schema';
import { analysisSetup, searchEngine } from './engine-refs';
import { getSetting, setSetting } from './settings';

/**
 * Analyses a game with an engine, at the depth set for it, replacing an earlier analysis with that
 * engine; or says why it can't. The engine is remembered as the one to analyse with.
 */
export async function analyseGame(
	db: Db,
	gameId: string,
	engineId: string | undefined
): Promise<{ analysis: AnalysisRow; error?: undefined } | { error: string }> {
	const engine = await searchEngine(engineId);
	if (!engine) return { error: 'Pick an installed engine that evaluates positions.' };
	setSetting(db, 'analysisEngine', engine.id);
	const depth = getSetting(db, 'analysisDepth');
	return { analysis: startAnalysis(db, analysisSetup, gameId, engine, depth) };
}

/** A FEN written the usual way; undefined when it isn't a legal position. */
export function legalFen(fen: unknown): string | undefined {
	const setup = typeof fen === 'string' ? parseFen(fen) : undefined;
	return setup?.isOk && Chess.fromSetup(setup.value).isOk ? makeFen(setup.value) : undefined;
}

/** What an engine makes of a legal position, at the depth set for analysis. */
export const evaluateFen = (db: Db, fen: string, engineId: string): Promise<PositionEval> =>
	evaluate(analysisSetup, engineId, fen, getSetting(db, 'analysisDepth'));
