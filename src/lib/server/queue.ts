import { analysisQueue } from './analyses';
import { hasGame, listDatabases } from './databases';
import type { Db } from './db/open';
import { nextSync, syncQueue } from './syncs';

/*
 * What the server is syncing and analysing, as the Databases overview shows it. A database's own
 * page only needs to know whether any of it is its own.
 */

export function serverQueue(db: Db) {
	const databases = listDatabases(db);
	const name = (id: string) => databases.find((d) => d.id === id)?.name ?? 'A deleted database';
	const { running, waiting } = syncQueue();
	return {
		analyses: analysisQueue(db),
		syncs: {
			running: running && { id: running.id, name: name(running.id), ...running.progress },
			waiting: waiting.map((id) => ({ id, name: name(id) })),
			automatic: databases.filter((d) => d.autoSync).map((d) => ({ id: d.id, name: d.name })),
			next: nextSync()
		}
	};
}

/** Whether analyses a database asked for, or of games it has, are running or waiting. */
export const databaseAnalysing = (db: Db, databaseId: string) =>
	analysisQueue(db).some((a) => a.databaseId === databaseId || hasGame(db, databaseId, a.gameId));
