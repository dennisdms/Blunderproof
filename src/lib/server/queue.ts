import { analysisQueue } from './analyses';
import { hasGame, listDatabases } from './databases';
import type { Db } from './db/open';
import { nextSync, syncQueue } from './syncs';

/*
 * What the server is syncing and analysing, as the Databases pages show it: all of it on the
 * overview, and a database's own part on its page.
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

/** The analyses a database asked for, or of games it has. */
export const databaseQueue = (db: Db, databaseId: string) =>
	analysisQueue(db).filter((a) => a.databaseId === databaseId || hasGame(db, databaseId, a.gameId));
