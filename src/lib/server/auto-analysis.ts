import { and, count, eq, inArray, isNull, ne } from 'drizzle-orm';
import { dropAutomatic, queueAutomatic } from './analyses';
import { getDatabase, setAutomation } from './databases';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { analysisSetup, engineRefs, searchEngine } from './engine-refs';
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
 * analyses it queued are dropped. Either needs an installed engine; says so when there's none.
 */
export async function setAutomaticAnalysis(
	db: Db,
	databaseId: string,
	automation: { analyze: boolean; review: boolean; engine?: string }
): Promise<{ error?: string }> {
	const automatic = automation.analyze || automation.review;
	if (automatic && !(await searchEngine(automation.engine))) {
		return { error: 'Pick an installed engine.' };
	}
	setAutomation(db, databaseId, automation);
	if (!automatic) dropAutomatic(db, databaseId);
	return {};
}

/** A database's games, as a subquery. */
const gamesOf = (db: Db, databaseId: string) =>
	db
		.select({ id: databaseGame.gameId })
		.from(databaseGame)
		.where(eq(databaseGame.databaseId, databaseId));

/** How many of a database's games an engine hasn't analysed, isn't to yet, or failed to. */
export function gamesToAnalyse(db: Db, databaseId: string, engineId: string) {
	return (
		db
			.select({ n: count() })
			.from(databaseGame)
			.leftJoin(
				analysis,
				and(
					eq(analysis.gameId, databaseGame.gameId),
					eq(analysis.engineId, engineId),
					ne(analysis.status, 'failed')
				)
			)
			.where(and(eq(databaseGame.databaseId, databaseId), isNull(analysis.id)))
			.get()?.n ?? 0
	);
}

/**
 * Queues every game a database has for analysis with an engine, newest first, behind analyses
 * asked for by hand. Games analysed or queued with it already are left as they are; ones it
 * failed on are tried again.
 */
export async function analyseAll(
	db: Db,
	databaseId: string,
	engineId: string | undefined
): Promise<{ error?: string }> {
	const engine = await searchEngine(engineId);
	if (!engine) return { error: 'Pick an installed engine.' };
	const games = gamesOf(db, databaseId);
	db.delete(analysis)
		.where(
			and(
				eq(analysis.engineId, engine.id),
				eq(analysis.status, 'failed'),
				inArray(analysis.gameId, games)
			)
		)
		.run();
	const gameIds = games.all().map((g) => g.id);
	queueAutomatic(db, analysisSetup, databaseId, gameIds, engine, getSetting(db, 'analysisDepth'));
	return {};
}
