import { eq, inArray } from 'drizzle-orm';
import { dropAutomatic, queueAutomatic } from './analyses';
import { getDatabase, setAutomation } from './databases';
import type { Db } from './db/open';
import { databaseGame, game } from './db/schema';
import { analysisSetup, engineRefs } from './engine-refs';
import { playerSide } from './games';
import { requestReview } from './reviews';
import { getSetting } from './settings';

/**
 * Analyses games a sync added, and puts them in Review, as their database asks. Reviewing needs
 * the analysis, so it's queued either way. A database's first import is its backlog, so it's
 * left alone.
 */
export async function analyseImported(
	db: Db,
	databaseId: string,
	gameIds: string[],
	initial: boolean
) {
	const d = getDatabase(db, databaseId);
	if (initial || !d?.analysisEngine || !(d.autoAnalyze || d.autoReview)) return;
	// An engine that's gone is still asked for, so its analyses fail and say why.
	const engine = (await engineRefs()).find((e) => e.id === d.analysisEngine) ?? {
		id: d.analysisEngine,
		name: d.analysisEngine
	};
	if (d.autoReview) {
		for (const g of db.select().from(game).where(inArray(game.id, gameIds)).all()) {
			requestReview(db, {
				gameId: g.id,
				databaseId,
				engineId: engine.id,
				side: playerSide(g, d.username),
				manual: false
			});
		}
	}
	queueAutomatic(db, analysisSetup, databaseId, gameIds, engine, getSetting(db, 'analysisDepth'));
}

/**
 * Sets what a database does with games syncs add. With neither analysing nor reviewing, the
 * analyses it queued are dropped.
 */
export function setAutomaticAnalysis(
	db: Db,
	databaseId: string,
	automation: { analyze: boolean; review: boolean; engine?: string }
) {
	setAutomation(db, databaseId, automation);
	if (!automation.analyze && !automation.review) dropAutomatic(db, databaseId);
}

/**
 * Queues every game a database has for analysis with an engine, newest first, behind analyses
 * asked for by hand. Games analysed or queued with it already are left as they are.
 */
export function analyseAll(db: Db, databaseId: string, engine: { id: string; name: string }) {
	const gameIds = db
		.select({ id: databaseGame.gameId })
		.from(databaseGame)
		.where(eq(databaseGame.databaseId, databaseId))
		.all()
		.map((g) => g.id);
	queueAutomatic(db, analysisSetup, databaseId, gameIds, engine, getSetting(db, 'analysisDepth'));
}
