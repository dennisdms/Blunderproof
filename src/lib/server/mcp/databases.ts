import { z } from 'zod';
import { STATS_RANGES, type StatsRange } from '../../accuracy';
import { analyseAll, gamesToAnalyse, setAutomaticAnalysis } from '../auto-analysis';
import { accuracyOver, numbersOf, openingsOf, ratingsOver, resultsOf } from '../database-stats';
import { deleteDatabase, getDatabase, listDatabases, renameDatabase, setMine } from '../databases';
import type { Database } from '../db/schema';
import { searchEngines, usualEngine } from '../engine-refs';
import { speedsOf } from '../games';
import { addDatabase } from '../new-database';
import { databaseAnalysing } from '../queue';
import { getSetting } from '../settings';
import { requestSync, setAutomaticSync, syncStatus } from '../syncs';
import { deletes, engine, fail, ok, reads, sets, speed, type AddTools } from './tool';

const month = z.string().regex(/^\d{4}-\d{2}$/, 'A month as YYYY-MM');
const automation = {
	autoSync: z.boolean().optional().describe('Sync every hour'),
	autoAnalyze: z.boolean().optional().describe('Analyse games that later syncs bring in'),
	autoReview: z
		.boolean()
		.optional()
		.describe('Analyse games that later syncs bring in and put them in the inbox to review')
};

export const databaseTools: AddTools = (server, db) => {
	const id = z.string().describe('Database id, from list_databases');
	const none = (id: string) => fail(`No database with id ${id}`);
	const engineFor = (d: Database | undefined, picked: string | undefined) =>
		picked ? { id: picked } : usualEngine(d?.analysisEngine, getSetting(db, 'analysisEngine'));

	server.registerTool(
		'list_databases',
		{
			description:
				'Lists the game databases, each one player’s games from Chess.com, with their settings and how many games they have. `mine` marks the user’s own.',
			annotations: reads
		},
		() => ok(listDatabases(db))
	);

	server.registerTool(
		'get_database',
		{
			description:
				'Gets a database’s settings, the speeds it has games at, how its sync is going or went, whether its games are being analysed, and how many each engine has left to analyse.',
			inputSchema: { id },
			annotations: reads
		},
		async ({ id }) => {
			const d = getDatabase(db, id);
			if (!d) return none(id);
			const engines = await searchEngines();
			return ok({
				...d,
				speeds: speedsOf(db, id).map(({ speed, games }) => ({ speed, games })),
				sync: syncStatus(id),
				analysing: databaseAnalysing(db, id),
				toAnalyse: engines.map((e) => ({ engine: e.id, games: gamesToAnalyse(db, id, e.id) }))
			});
		}
	);

	server.registerTool(
		'create_database',
		{
			description:
				'Creates a database of a Chess.com player’s games and starts importing them. get_database says how that’s going.',
			inputSchema: {
				username: z.string().trim().describe('The player’s Chess.com username'),
				name: z.string().trim().optional().describe('The username if left out'),
				mine: z
					.boolean()
					.optional()
					.describe('Whether the player is the user; if left out, true for the first database'),
				timeClasses: z.array(speed).min(1).default(['bullet', 'blitz', 'rapid', 'daily']),
				since: month.optional().describe('First month to import, YYYY-MM; all games if left out'),
				until: month.optional().describe('Last month to import, YYYY-MM; this month if left out'),
				...automation,
				engine
			}
		},
		async ({ engine, autoSync = false, autoAnalyze = false, autoReview = false, ...d }) => {
			const added = await addDatabase(db, {
				...d,
				source: 'chesscom',
				autoSync,
				autoAnalyze,
				autoReview,
				engine: autoAnalyze || autoReview ? (await engineFor(undefined, engine))?.id : undefined
			});
			return added.error !== undefined ? fail(added.error) : ok({ id: added.id, importing: true });
		}
	);

	server.registerTool(
		'update_database',
		{
			description:
				'Changes a database’s name, whether it’s the user’s own games, and what happens by itself. What’s left out stays as it is. Turning autoSync on also syncs now.',
			inputSchema: {
				id,
				name: z.string().trim().min(1).optional(),
				mine: z.boolean().optional(),
				...automation,
				engine
			},
			annotations: sets
		},
		async ({ id, name, mine, autoSync, autoAnalyze, autoReview, engine }) => {
			const d = getDatabase(db, id);
			if (!d) return none(id);
			if (autoAnalyze !== undefined || autoReview !== undefined || engine) {
				const { error } = await setAutomaticAnalysis(db, id, {
					analyze: autoAnalyze ?? d.autoAnalyze,
					review: autoReview ?? d.autoReview,
					engine: (await engineFor(d, engine))?.id
				});
				if (error) return fail(error);
			}
			if (name) renameDatabase(db, id, name);
			if (mine !== undefined) setMine(db, id, mine);
			if (autoSync !== undefined) setAutomaticSync(db, id, autoSync);
			return ok(getDatabase(db, id));
		}
	);

	server.registerTool(
		'sync_database',
		{
			description:
				'Fetches a database’s new games from Chess.com, in the background. get_database says how that’s going.',
			inputSchema: { id },
			annotations: sets
		},
		({ id }) => {
			if (!getDatabase(db, id)) return none(id);
			requestSync(db, id);
			return ok(syncStatus(id));
		}
	);

	server.registerTool(
		'analyse_database',
		{
			description:
				'Queues every game of a database that an engine hasn’t analysed yet. It can take hours for many games; list_jobs shows the queue.',
			inputSchema: { id, engine },
			annotations: sets
		},
		async ({ id, engine }) => {
			const d = getDatabase(db, id);
			if (!d) return none(id);
			const picked = (await engineFor(d, engine))?.id;
			const games = picked ? gamesToAnalyse(db, id, picked) : 0;
			const { error } = await analyseAll(db, id, picked);
			return error ? fail(error) : ok({ engine: picked, queued: games });
		}
	);

	server.registerTool(
		'delete_database',
		{
			description:
				'Deletes a database with its games, unless another database has them too, and their analyses and reviews. This cannot be undone.',
			inputSchema: { id },
			annotations: deletes
		},
		({ id }) => {
			const d = getDatabase(db, id);
			if (!d) return none(id);
			deleteDatabase(db, id);
			return ok({ deleted: id, name: d.name });
		}
	);

	server.registerTool(
		'get_database_stats',
		{
			description:
				'Gets how the player of a database does: results by color and ratings by speed over all time, and for a range, accuracy in analysed games, the openings played most with their results, and simple numbers. Shares go from 0 to 1, times are in ms.',
			inputSchema: {
				id,
				range: z
					.enum(STATS_RANGES.map((r) => r.id) as [StatsRange, ...StatsRange[]])
					.default('all')
					.describe('`latest` is the last 30 games; the others are the last 7, 30, 90 or 365 days'),
				speed: speed.optional().describe('Only games at this speed')
			},
			annotations: reads
		},
		({ id, range, speed }) => {
			const d = getDatabase(db, id);
			if (!d) return none(id);
			const controls = speed && (speedsOf(db, id).find((s) => s.speed === speed)?.controls ?? []);
			const accuracy = accuracyOver(db, id, d.username, range, controls);
			return ok({
				player: d.username,
				results: resultsOf(db, id, d.username, controls),
				ratings: ratingsOver(db, id, d.username)
					.filter((r) => !speed || r.speed === speed)
					.map(({ days, ...r }) => ({
						...r,
						/** What each month ended on. */
						months: Object.fromEntries(
							days.map((day) => [day.at.toISOString().slice(0, 7), day.rating])
						)
					})),
				range,
				numbers: numbersOf(db, id, d.username, range, controls),
				accuracy: accuracy.length
					? {
							average: accuracy.reduce((sum, g) => sum + g.accuracy, 0) / accuracy.length,
							games: accuracy.length,
							latest: accuracy.slice(-20).reverse()
						}
					: undefined,
				openings: openingsOf(db, id, d.username, range, controls)
			});
		}
	);
};
