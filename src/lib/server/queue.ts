import { analysisQueue, queuedCount } from './analyses';
import { hasGame, listDatabases } from './databases';
import type { Db } from './db/open';
import { installingEngines } from './engines';
import { nextSync, syncQueue } from './syncs';

/*
 * What the server is working on, as the list of jobs shows it. A database's own
 * page only needs to know whether any of it is its own.
 */

/** How many jobs are running or waiting. */
export function jobCount() {
	const { running, waiting } = syncQueue();
	return queuedCount() + (running ? 1 : 0) + waiting.length + installingEngines().length;
}

export type ServerQueue = ReturnType<typeof serverQueue>;

/** Every job running, waiting or scheduled; sent as JSON. */
export function serverQueue(db: Db) {
	const databases = listDatabases(db);
	const name = (id: string) => databases.find((d) => d.id === id)?.name ?? 'A deleted database';
	const { running, waiting } = syncQueue();
	return {
		count: jobCount(),
		engines: installingEngines(),
		analyses: analysisQueue(db),
		syncs: {
			running: running && { id: running.id, name: name(running.id), ...running.progress },
			waiting: waiting.map((id) => ({ id, name: name(id) })),
			automatic: databases.filter((d) => d.autoSync).map((d) => ({ id: d.id, name: d.name })),
			next: nextSync()?.toISOString()
		}
	};
}

/** Whether analyses a database asked for, or of games it has, are running or waiting. */
export const databaseAnalysing = (db: Db, databaseId: string) =>
	analysisQueue(db).some((a) => a.databaseId === databaseId || hasGame(db, databaseId, a.gameId));
