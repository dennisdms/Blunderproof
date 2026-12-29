import { z } from 'zod';
import { gameReport } from '../../game-report';
import { formatClock, formatTimeControl, replay } from '../../games';
import { FLAGGED } from '../../review';
import { resultFor, timeClass } from '../../targets';
import { analyseGame } from '../analyse';
import { cancelAnalysis, listAnalyses } from '../analyses';
import { openingNames } from '../database-stats';
import { getDatabase } from '../databases';
import { usualEngine } from '../engine-refs';
import {
	databasesOf,
	gameExists,
	getGame,
	listGames,
	PAGE_SIZE,
	playerSide,
	setSide,
	speedsOf
} from '../games';
import { openingOf } from '../openings';
import { reviewsOfGame } from '../reviews';
import { getSetting } from '../settings';
import {
	engine,
	fail,
	lineFrom,
	numbered,
	ok,
	reads,
	result,
	sets,
	speed,
	type AddTools
} from './tool';

const day = z.iso.date().optional();

export const gameTools: AddTools = (server, db) => {
	const id = z.string().describe('Game id, from list_games');
	const none = (id: string) => fail(`No game with id ${id}`);

	server.registerTool(
		'list_games',
		{
			description: `Lists a database’s games, newest first, ${PAGE_SIZE} a page: players, result, opening, and how analysis and review stand. \`side\` is the player’s.`,
			inputSchema: {
				database: z.string().describe('Database id, from list_databases'),
				speed: speed.optional(),
				result: result.optional().describe('How it went for the database’s player'),
				opponent: z.string().trim().optional().describe('Part of the opponent’s name'),
				from: day.describe('First day, YYYY-MM-DD'),
				to: day.describe('Last day, YYYY-MM-DD'),
				page: z.number().int().min(1).default(1)
			},
			annotations: reads
		},
		({ database, speed, result, opponent, from, to, page }) => {
			const d = getDatabase(db, database);
			if (!d) return fail(`No database with id ${database}`);
			const controls = speed && (speedsOf(db, d.id).find((s) => s.speed === speed)?.controls ?? []);
			const { games, total } = listGames(db, d.id, d.username, {
				controls,
				result,
				opponent,
				from: from ? new Date(`${from}T00:00:00Z`) : undefined,
				before: to ? new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000) : undefined,
				page,
				engine: d.analysisEngine
			});
			const openings = openingNames(
				db,
				games.map((g) => g.id)
			);
			return ok({
				total,
				page,
				pages: Math.ceil(total / PAGE_SIZE),
				games: games.map((g) => ({
					...g,
					speed: timeClass(g.timeControl),
					outcome: resultFor(g.result, g.side),
					opening: openings.get(g.id)
				}))
			});
		}
	);

	server.registerTool(
		'get_game',
		{
			description:
				'Gets a game: its moves with the clock after each, its opening, reviews and analyses, and from an analysis each side’s accuracy and each move’s eval (from White’s side) and class, with the engine’s line instead of moves that gave something away.',
			inputSchema: {
				id,
				engine: z
					.string()
					.optional()
					.describe('Whose analysis to show; the latest finished one if left out')
			},
			annotations: reads
		},
		({ id, engine }) => {
			const databases = databasesOf(db, id);
			const player = databases[0]?.username ?? '';
			const g = getGame(db, id, player);
			if (!g) return none(id);
			const analyses = listAnalyses(db, id);
			const shown = engine
				? analyses.find((a) => a.engineId === engine)
				: (analyses.findLast((a) => a.status === 'done') ?? analyses.at(-1));
			if (engine && !shown) return fail(`The game has no analysis with ${engine}`);
			const { ucis, fens } = replay(g.moves);
			const { opening, bookPlies } = openingOf(g.moves);
			const evals = shown?.evals ?? [];
			const report = gameReport(ucis, evals, bookPlies);
			const side = playerSide(g, player);
			return ok({
				id,
				white: g.white,
				black: g.black,
				whiteElo: g.whiteElo,
				blackElo: g.blackElo,
				result: g.result,
				playerSide: side,
				outcome: resultFor(g.result, side),
				boardSide: g.side,
				timeControl: formatTimeControl(g.timeControl),
				speed: timeClass(g.timeControl),
				playedAt: g.playedAt,
				link: g.link,
				opening,
				databases: databases.map(({ id, name }) => ({ id, name })),
				reviews: reviewsOfGame(db, id).map(({ id, status, reviewedAt, notes }) => ({
					id,
					status,
					reviewedAt,
					notes
				})),
				analyses: analyses.map((a) => ({
					engine: a.engineId,
					name: a.engineName,
					depth: a.depth,
					status: a.status,
					error: a.error
				})),
				analysis: shown && { engine: shown.engineId, accuracy: report.accuracy },
				moves: g.moves.map((san, i) => {
					const cls = report.mark(Array<number>(i + 1).fill(0))?.id;
					const pv = evals[i]?.pv;
					const flagged = FLAGGED.some((f) => f === cls);
					return {
						ply: i + 1,
						move: numbered(i + 1, san),
						clock: g.clocks?.[i] != null ? formatClock(g.clocks[i]) : undefined,
						eval: report.labels[i + 1],
						class: cls,
						better: flagged && pv ? lineFrom(fens[i], pv) : undefined
					};
				})
			});
		}
	);

	server.registerTool(
		'analyse_game',
		{
			description:
				'Queues a game for analysis with an engine, ahead of a database’s own, replacing an earlier analysis with that engine. It takes a while; get_game shows how far it is.',
			inputSchema: { id, engine }
		},
		async ({ id, engine }) => {
			if (!gameExists(db, id)) return none(id);
			const picked = engine ?? (await usualEngine(getSetting(db, 'analysisEngine')))?.id;
			const started = await analyseGame(db, id, picked);
			if (started.error !== undefined) return fail(started.error);
			const { engineId, engineName, depth, status } = started.analysis;
			return ok({ engine: engineId, name: engineName, depth, status });
		}
	);

	server.registerTool(
		'delete_analysis',
		{
			description: 'Stops a game’s analysis with an engine if it’s under way, and deletes it.',
			inputSchema: { id, engine: z.string().describe('The analysis’s engine, from get_game') },
			annotations: { destructiveHint: true }
		},
		({ id, engine }) => {
			if (!listAnalyses(db, id).some((a) => a.engineId === engine)) {
				return fail(`The game has no analysis with ${engine}`);
			}
			cancelAnalysis(db, id, engine);
			return ok({ deleted: engine });
		}
	);

	server.registerTool(
		'set_board_side',
		{
			description: 'Sets which side a game’s board is seen from.',
			inputSchema: { id, side: z.enum(['white', 'black']) },
			annotations: sets
		},
		({ id, side }) => {
			if (!gameExists(db, id)) return none(id);
			setSide(db, id, side);
			return ok({ id, side });
		}
	);
};
