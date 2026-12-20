import { dropAutomatic, queueAutomatic } from './analyses';
import { getDatabase, setAutoAnalyze } from './databases';
import type { Db } from './db/open';
import { analysisSetup, engineRefs } from './engine-refs';
import { getSetting } from './settings';

/**
 * Queues games a sync added for analysis, when their database analyses new games. A database's
 * first import is its backlog, so it isn't analysed.
 */
export async function analyseImported(
	db: Db,
	databaseId: string,
	gameIds: string[],
	initial: boolean
) {
	const d = getDatabase(db, databaseId);
	if (initial || !d?.autoAnalyze || !d.analysisEngine) return;
	// An engine that's gone is still asked for, so its analyses fail and say why.
	const engine = (await engineRefs()).find((e) => e.id === d.analysisEngine) ?? {
		id: d.analysisEngine,
		name: d.analysisEngine
	};
	queueAutomatic(db, analysisSetup, databaseId, gameIds, engine, getSetting(db, 'analysisDepth'));
}

/** Turns a database's analysis of new games on with an engine, or off, dropping what it queued. */
export function setAutomaticAnalysis(db: Db, databaseId: string, engine: string | null) {
	setAutoAnalyze(db, databaseId, engine);
	if (!engine) dropAutomatic(db, databaseId);
}
