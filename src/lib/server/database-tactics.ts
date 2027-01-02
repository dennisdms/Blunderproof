import type { Color } from 'chessops/types';
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { STATS_RANGES, type StatsRange } from '../accuracy';
import { replay } from '../games';
import { tacticsInGame, type GameTactic, type GameTactics, type TacticKind } from '../tactics';
import { resultFor } from '../targets';
import { RECENT } from './database-stats';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { gamesOf, playerSide } from './games';

/*
 * The tactics in a database's analysed games together: those its player found, those either side
 * missed, and those played against them.
 */

/** With fewer analysed games than this, numbers say more about luck. */
export const ENOUGH_GAMES = 10;
const DAY_MS = 86_400_000;

/** What came of a tactic, for the player: `spared` is one the opponent missed. */
export type Outcome = 'found' | 'missed' | 'spared' | 'allowed';

export interface Motif {
	kind: TacticKind;
	found: number;
	/** By either side. */
	missed: number;
	/** How many of the missed were the opponent's. */
	spared: number;
	allowed: number;
}

/** A tactic someone missed, or that was played against the player. */
export interface TacticPosition {
	id: string;
	game: string;
	ply: number;
	outcome: Exclude<Outcome, 'found'>;
	kind: TacticKind;
	fen: string;
	/** The player's side. */
	side: Color;
	/** The move that allowed it, or that was played instead of it. */
	played: GameTactic['tactic'];
	tactic: GameTactic['tactic'];
	/** How much of their winning chances it gave away, of 100. */
	cost: number;
	opponent: string;
	playedAt: Date | null;
}

const playedAt = sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`;

/** Each analysis's tactics, for as long as the server runs: a finished one never changes. */
const known = new WeakMap<Db, Map<number, GameTactics>>();

function tacticsOfGames(db: Db, ids: number[]): Map<number, GameTactics> {
	const found = known.get(db) ?? new Map<number, GameTactics>();
	known.set(db, found);
	const missing = ids.filter((id) => !found.has(id));
	// In batches, as evals take room.
	for (let i = 0; i < missing.length; i += 100) {
		const rows = db
			.select({ id: analysis.id, evals: analysis.evals, moves: game.moves })
			.from(analysis)
			.innerJoin(game, eq(game.id, analysis.gameId))
			.where(inArray(analysis.id, missing.slice(i, i + 100)))
			.all();
		for (const r of rows) found.set(r.id, tacticsInGame(replay(r.moves), r.evals));
	}
	return found;
}

function outcomeOf(t: GameTactic, side: Color): Outcome {
	if (t.by === side) return t.taken ? 'found' : 'missed';
	return t.taken ? 'allowed' : 'spared';
}

/** The tactics in the analysed games of a range, and how the player did in the time before it. */
export function tacticsOver(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'all',
	controls?: string[],
	now = new Date()
) {
	/** The analysed games between two times, latest first. */
	const analysed = (from?: number, to?: number) => {
		const rows = db
			.select({
				id: game.id,
				white: game.white,
				black: game.black,
				result: game.result,
				playedAt: game.playedAt,
				analysis: analysis.id
			})
			.from(databaseGame)
			.innerJoin(game, eq(game.id, databaseGame.gameId))
			.innerJoin(analysis, and(eq(analysis.gameId, game.id), eq(analysis.status, 'done')))
			.where(
				and(
					gamesOf(databaseId, controls),
					from === undefined ? undefined : gte(playedAt, from),
					to === undefined ? undefined : lt(playedAt, to)
				)
			)
			// A game can have an analysis for each engine; its latest counts.
			.orderBy(desc(playedAt), desc(analysis.createdAt))
			.all();
		return [...new Map(rows.toReversed().map((g) => [g.id, g])).values()].reverse();
	};
	const days = STATS_RANGES.find((r) => r.id === range)?.days;
	const start = days && now.getTime() - days * DAY_MS;
	const all = analysed(start);
	const games = range === 'latest' ? all.slice(0, RECENT) : all;
	const earlier = start
		? analysed(start - days * DAY_MS, start)
		: range === 'latest'
			? all.slice(RECENT, 2 * RECENT)
			: [];

	const read = (list: typeof games) => {
		const tactics = tacticsOfGames(
			db,
			list.map((g) => g.analysis)
		);
		return list.map((g) => {
			const side = playerSide(g, player);
			const { tactics: own, decided } = tactics.get(g.analysis)!;
			return {
				...g,
				side,
				decided: decided[side],
				tactics: own.map((t) => ({ ...t, outcome: outcomeOf(t, side) }))
			};
		});
	};
	const count = (list: ReturnType<typeof read>) => {
		const through = list.flatMap((g) => g.tactics);
		const of = (outcome: Outcome) => through.filter((t) => t.outcome === outcome);
		const chances = of('found').length + of('missed').length;
		return {
			/** The share of the player's chances they found, of 100, if there were any. */
			found: chances ? (100 * of('found').length) / chances : undefined,
			/** How many were played against them, per game. */
			allowed: of('allowed').length / list.length,
			through,
			of
		};
	};

	if (games.length < ENOUGH_GAMES) return { games: games.length, enough: false as const };
	const read1 = read(games);
	const { through, of, ...rates } = count(read1);
	const before = earlier.length < ENOUGH_GAMES ? undefined : count(read(earlier));
	const total = (m: Motif) => m.found + m.missed + m.allowed;
	const motifs: Motif[] = [...Map.groupBy(through, (t) => t.kind)]
		.map(([kind, own]) => {
			const n = (outcome: Outcome) => own.filter((t) => t.outcome === outcome).length;
			const spared = n('spared');
			return {
				kind,
				found: n('found'),
				missed: n('missed') + spared,
				spared,
				allowed: n('allowed')
			};
		})
		.sort((a, b) => Number(a.kind === 'other') - Number(b.kind === 'other') || total(b) - total(a));
	const lost = read1.filter((g) => resultFor(g.result, g.side) === 'lost');
	const perGame = (outcome: 'missed' | 'allowed') =>
		of(outcome).reduce((sum, t) => sum + t[outcome], 0) / games.length;
	return {
		games: games.length,
		enough: true as const,
		...rates,
		before: before && { found: before.found, allowed: before.allowed },
		/** The most frequent first, and the rest last. */
		motifs,
		/** Each game's, oldest first; missed by either side. */
		perGame: read1
			.map((g) => {
				const n = (...outcomes: Outcome[]) =>
					g.tactics.filter((t) => outcomes.includes(t.outcome)).length;
				return { found: n('found'), missed: n('missed', 'spared'), allowed: n('allowed') };
			})
			.reverse(),
		losses: { all: lost.length, decided: lost.filter((g) => g.decided).length },
		/** Winning chances given away per game, of 100. */
		cost: { missed: perGame('missed'), allowed: perGame('allowed') },
		/** The latest first. */
		positions: read1.flatMap((g) =>
			g.tactics.flatMap(({ outcome, ...t }): TacticPosition[] =>
				outcome === 'found'
					? []
					: [
							{
								id: `${g.id}-${t.ply}`,
								game: g.id,
								ply: t.ply,
								outcome,
								kind: t.kind,
								fen: t.fen,
								side: g.side,
								played: outcome === 'allowed' ? t.mistake : t.reply,
								tactic: t.tactic,
								cost: outcome === 'allowed' ? t.allowed : t.missed,
								opponent: g.side === 'white' ? g.black : g.white,
								playedAt: g.playedAt
							}
						]
			)
		)
	};
}

export type TacticStats = ReturnType<typeof tacticsOver>;

/** Without what only the Tactics page shows. */
export const inShort = (t: TacticStats) =>
	t.enough
		? { games: t.games, enough: t.enough, found: t.found, allowed: t.allowed, motifs: t.motifs }
		: t;
