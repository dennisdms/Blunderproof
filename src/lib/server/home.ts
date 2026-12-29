import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { lastPosition, replay } from '../games';
import type { PositionEval } from '../review';
import {
	findTargets,
	resultFor,
	timeClass,
	winFor,
	type GameResult,
	type TimeClass
} from '../targets';
import { countDays, dayOf, daysAgo } from './days';
import type { Db } from './db/open';
import { analysis, database, databaseGame, game, review, reviewLog } from './db/schema';
import { listDecksWithPictures } from './decks';
import { playerSide } from './games';
import { openingOf } from './openings';
import { listInbox } from './reviews';

/*
 * What the Home page shows: what's waiting for you today, and how your own games went this week.
 * Decks and reviews are always yours; games only count from databases marked as yours.
 */

const WEEK_MS = 7 * 86_400_000;
/** How many losses Home lists. */
const LOSSES = 3;
/** From these winning chances on, you're winning: about three pawns up. */
const WINNING = 75;

export function home(db: Db, now = new Date()) {
	return {
		practice: practiceNext(db, now),
		review: reviewNext(db, now),
		streak: streak(db, now),
		week: week(db, now)
	};
}

/**
 * The deck with the most to practice today, how many others have some, and if none, what's next.
 * Decks passed on today are left out.
 */
function practiceNext(db: Db, now: Date) {
	const decks = listDecksWithPictures(db, now);
	const waiting = decks
		.filter((d) => !d.passedToday && d.due + d.newToday > 0)
		.sort((a, b) => b.due + b.newToday - (a.due + a.newToday));
	const upcoming = decks.flatMap((d) => (d.nextDue ? [d.nextDue.getTime()] : []));
	return {
		decks: decks.length,
		next: waiting.at(0),
		more: Math.max(0, waiting.length - 1),
		nextDue: upcoming.length ? new Date(Math.min(...upcoming)) : undefined
	};
}

/** The first game in the inbox, and how many others there are. */
function reviewNext(db: Db, now: Date) {
	const games = listInbox(db, {}, now);
	const next = games.at(0);
	const moves =
		next &&
		db.select({ moves: game.moves }).from(game).where(eq(game.id, next.gameId)).get()!.moves;
	return {
		next: next && { ...next, ...lastPosition(moves!) },
		more: Math.max(0, games.length - 1)
	};
}

/** Days practiced in a row up to today, or to yesterday while there's still today to practice. */
export function streak(db: Db, now = new Date()): number {
	const perDay = countDays(
		db
			.select({ at: reviewLog.review })
			.from(reviewLog)
			.all()
			.map((r) => r.at)
	);
	const on = (n: number) => perDay.has(dayOf(daysAgo(now, n)));
	const from = on(0) ? 0 : 1;
	let days = 0;
	while (on(from + days)) days++;
	return days;
}

/**
 * How your games of the last 7 days went, in all databases marked as yours; nothing without any
 * of those.
 */
function week(db: Db, now: Date) {
	const mine = db.select({ id: database.id }).from(database).where(eq(database.mine, true)).all();
	if (mine.length === 0) return undefined;

	const rows = db
		.select({
			id: game.id,
			databaseId: database.id,
			username: database.username,
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			result: game.result,
			timeControl: game.timeControl,
			playedAt: game.playedAt
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.innerJoin(database, eq(database.id, databaseGame.databaseId))
		.where(eq(database.mine, true))
		.orderBy(desc(game.playedAt))
		.all();
	const since = now.getTime() - WEEK_MS;
	const seen = new Set<string>();
	const games = rows.flatMap(({ username, whiteElo, blackElo, playedAt, ...g }) => {
		// Two of your databases can have the same game.
		if (!playedAt || seen.has(g.id)) return [];
		seen.add(g.id);
		const side = playerSide(g, username);
		const white = side === 'white';
		return {
			id: g.id,
			databaseId: g.databaseId,
			side,
			player: white ? g.white : g.black,
			opponent: white ? g.black : g.white,
			rating: white ? whiteElo : blackElo,
			opponentRating: white ? blackElo : whiteElo,
			result: resultFor(g.result, side),
			timeControl: g.timeControl,
			recent: playedAt.getTime() >= since
		};
	});

	const results: Record<GameResult, number> = { won: 0, drawn: 0, lost: 0 };
	for (const g of games) if (g.recent && g.result) results[g.result]++;
	const lost = games.filter((g) => g.recent && g.result === 'lost');
	return { results, ratings: ratings(games), losses: losses(db, lost) };
}

interface Rated {
	player: string;
	rating: number | null;
	timeControl: string | null;
	recent: boolean;
}

/**
 * The rating at each speed played this week, the most played first, and how it changed since the
 * last game before, or without one, since the week's first. Each of your accounts has its own.
 */
function ratings(games: Rated[]) {
	const all = new Map<
		string,
		{ player: string; speed: TimeClass; games: number; now: number; from: number; before: boolean }
	>();
	// Latest first.
	for (const { player, rating, timeControl, recent } of games) {
		const speed = timeClass(timeControl);
		if (!speed || !rating) continue;
		const key = `${player.toLowerCase()} ${speed}`;
		const r = all.get(key);
		if (recent) {
			if (r) Object.assign(r, { games: r.games + 1, from: rating });
			else all.set(key, { player, speed, games: 1, now: rating, from: rating, before: false });
		} else if (r && !r.before) Object.assign(r, { from: rating, before: true });
	}
	return [...all.values()]
		.sort((a, b) => b.games - a.games)
		.map(({ player, speed, now, from }) => ({ player, speed, now, change: now - from }));
}

/** Why a loss is worth a look, by its analysis, and the ply of the move it's about. */
export interface LossReason {
	kind: 'winning' | 'blunder';
	/** Missing when you were still winning as the game ended. */
	ply?: number;
	/** How much it stands out, to list those that do most first. */
	weight: number;
}

/**
 * What stands out in a game you lost: that you were winning, and the move after which you no
 * longer were, or else your costliest blunder while the game was open.
 */
export function lossReason(
	moves: string[],
	evals: PositionEval[],
	side: 'white' | 'black'
): LossReason | undefined {
	const chances = evals.map((e) => winFor(e, side) ?? 0);
	const last = chances.findLastIndex((w) => w >= WINNING);
	if (last >= 0) {
		return {
			kind: 'winning',
			ply: last < moves.length ? last + 1 : undefined,
			weight: 100 + Math.max(...chances)
		};
	}
	const worst = findTargets(replay(moves).ucis, evals, openingOf(moves).bookPlies, side)
		.filter((t) => t.class === 'blunder')
		.sort((a, b) => b.loss - a.loss)
		.at(0);
	return worst && { kind: 'blunder', ply: worst.ply, weight: worst.loss };
}

/**
 * The losses most worth a review: those whose analysis says why first, then the latest. Ones
 * reviewed or in the inbox are left out.
 */
function losses<T extends { id: string; side: 'white' | 'black' }>(db: Db, lost: T[]) {
	const ids = lost.map((g) => g.id);
	const taken = new Set(
		db
			.select({ id: review.gameId })
			.from(review)
			.where(and(inArray(review.gameId, ids), ne(review.status, 'waiting')))
			.all()
			.map((r) => r.id)
	);
	const moves = new Map(
		db
			.select({ id: game.id, moves: game.moves })
			.from(game)
			.where(inArray(game.id, ids))
			.all()
			.map((g) => [g.id, g.moves])
	);
	// A game can have an analysis for each engine; its latest counts.
	const evals = new Map(
		db
			.select({ id: analysis.gameId, evals: analysis.evals })
			.from(analysis)
			.where(and(inArray(analysis.gameId, ids), eq(analysis.status, 'done')))
			.orderBy(analysis.createdAt)
			.all()
			.map((a) => [a.id, a.evals])
	);
	return lost
		.filter((g) => !taken.has(g.id))
		.map((g) => {
			const analysed = evals.get(g.id);
			return { ...g, reason: analysed && lossReason(moves.get(g.id)!, analysed, g.side) };
		})
		.sort((a, b) => (b.reason?.weight ?? 0) - (a.reason?.weight ?? 0))
		.slice(0, LOSSES)
		.map((g) => ({ ...g, ...lastPosition(moves.get(g.id)!.slice(0, g.reason?.ply)) }));
}
