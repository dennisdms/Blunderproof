import { and, count, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { makeUci } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import { lastPosition } from '../games';
import { Rating } from '../srs';
import { CAUSES, resultFor } from '../targets';
import { positionAt, sansAt } from '../tree';
import { deckCards } from './cards';
import type { Db } from './db/open';
import {
	analysis,
	card,
	database,
	databaseGame,
	game,
	review,
	reviewLog,
	reviewTarget
} from './db/schema';
import { getDeck, listDecksWithPictures } from './decks';
import { playerSide } from './games';
import { listInbox } from './reviews';

/* What the Home page shows: what to do next, and how practice and reviews have been going. */

/** How many weeks of practice the streak's calendar covers, this one included. */
export const WEEKS = 26;
const LESSONS = 30;
const LATEST = 5;
const MISSED = 5;

const daysAgo = (now: Date, n: number) =>
	new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);

/** A local day as `YYYY-MM-DD`. */
const dayOf = (d: Date) =>
	[d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export function home(db: Db, now = new Date()) {
	return {
		practice: practiceNext(db, now),
		review: reviewNext(db, now),
		lessons: lessons(db),
		streak: streak(db, now),
		causes: causes(db, now),
		missed: missed(db, now),
		latest: latestGames(db)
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
		moves: waiting.reduce((n, d) => n + d.due + d.newToday, 0),
		next: waiting.at(0),
		more: Math.max(0, waiting.length - 1),
		nextDue: upcoming.length ? new Date(Math.min(...upcoming)) : undefined
	};
}

/** The first game in the inbox, and how many there are. */
function reviewNext(db: Db, now: Date) {
	const games = listInbox(db, {}, now);
	const next = games.at(0);
	const moves =
		next &&
		db.select({ moves: game.moves }).from(game).where(eq(game.id, next.gameId)).get()!.moves;
	return { games: games.length, next: next && { ...next, ...lastPosition(moves!) } };
}

/** The lessons you wrote in reviews, latest first, each with the move it's about. */
function lessons(db: Db) {
	return db
		.select({
			id: reviewTarget.id,
			lesson: reviewTarget.lesson,
			ply: reviewTarget.ply,
			reviewId: review.id,
			reviewedAt: review.reviewedAt,
			side: review.side,
			white: game.white,
			black: game.black,
			moves: game.moves
		})
		.from(reviewTarget)
		.innerJoin(review, eq(review.id, reviewTarget.reviewId))
		.innerJoin(game, eq(game.id, review.gameId))
		.where(and(isNotNull(reviewTarget.lesson), eq(review.status, 'reviewed')))
		.orderBy(desc(review.reviewedAt), reviewTarget.ply)
		.limit(LESSONS)
		.all()
		.map(({ moves, white, black, lesson, ...t }) => ({
			...t,
			lesson: lesson!,
			san: moves[t.ply - 1],
			opponent: t.side === 'white' ? black : white,
			...lastPosition(moves.slice(0, t.ply))
		}));
}

/**
 * Moves practiced on each day of the last weeks, Monday first, and the days in a row up to today,
 * or to yesterday while there's still today to practice.
 */
export function streak(db: Db, now = new Date()) {
	const perDay = new Map<string, number>();
	for (const { at } of db.select({ at: reviewLog.review }).from(reviewLog).all()) {
		const day = dayOf(at);
		perDay.set(day, (perDay.get(day) ?? 0) + 1);
	}
	const on = (n: number) => perDay.get(dayOf(daysAgo(now, n))) ?? 0;

	const today = on(0) > 0;
	let days = 0;
	while (on(days + (today ? 0 : 1)) > 0) days++;

	const weekday = (now.getDay() + 6) % 7;
	const first = (WEEKS - 1) * 7 + weekday;
	const calendar = Array.from({ length: first + 1 }, (_, i) => ({
		day: dayOf(daysAgo(now, first - i)),
		moves: on(first - i)
	}));
	return {
		days,
		today,
		week: calendar.slice(-weekday - 1).reduce((n, d) => n + d.moves, 0),
		calendar
	};
}

/** Why your moves went wrong in the last 30 days' reviews, commonest first. */
function causes(db: Db, now: Date) {
	const rows = db
		.select({ cause: reviewTarget.cause, n: count() })
		.from(reviewTarget)
		.innerJoin(review, eq(review.id, reviewTarget.reviewId))
		.where(and(isNotNull(reviewTarget.cause), gte(review.reviewedAt, daysAgo(now, 30))))
		.groupBy(reviewTarget.cause)
		.orderBy(desc(count()))
		.all();
	return rows.flatMap(({ cause, n }) => {
		const label = CAUSES.find((c) => c.id === cause)?.label;
		return label ? [{ label, n }] : [];
	});
}

/** The deck moves you got wrong most in the last 90 days, at least twice. */
function missed(db: Db, now: Date) {
	const misses = count();
	const rows = db
		.select({ deckId: card.deckId, key: card.key, misses })
		.from(reviewLog)
		.innerJoin(card, eq(card.id, reviewLog.cardId))
		.where(and(eq(reviewLog.rating, Rating.Again), gte(reviewLog.review, daysAgo(now, 90))))
		.groupBy(card.id)
		.having(gte(misses, 2))
		.orderBy(desc(misses), desc(sql`max(${reviewLog.review})`))
		.limit(MISSED)
		.all();
	const decks = new Map(
		[...new Set(rows.map((r) => r.deckId))].map((id) => {
			const deck = getDeck(db, id)!;
			return [id, { deck, paths: new Map(deckCards(db, deck).map((c) => [c.key, c.path])) }];
		})
	);
	return rows.flatMap((r) => {
		const { deck, paths } = decks.get(r.deckId)!;
		const path = paths.get(r.key);
		if (!path) return [];
		const { pos, lastMove } = positionAt(deck.tree, path);
		return [
			{
				key: `${r.deckId} ${r.key}`,
				deck: { id: deck.id, name: deck.name, color: deck.color },
				misses: r.misses,
				path,
				/** The move you didn't know the reply to; none at the start. */
				after: sansAt(deck.tree, path).at(-1),
				fen: makeFen(pos.toSetup()),
				lastMove: lastMove && makeUci(lastMove)
			}
		];
	});
}

/** The games played last, in any database, with your accuracy where they're analysed. */
function latestGames(db: Db) {
	const rows = db
		.select({
			id: game.id,
			databaseId: database.id,
			username: database.username,
			white: game.white,
			black: game.black,
			result: game.result,
			moves: game.moves
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.innerJoin(database, eq(database.id, databaseGame.databaseId))
		.groupBy(game.id)
		.orderBy(desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`))
		.limit(LATEST)
		.all();
	const accuracy = new Map(
		db
			.select({
				gameId: analysis.gameId,
				white: analysis.accuracyWhite,
				black: analysis.accuracyBlack
			})
			.from(analysis)
			.where(
				and(
					inArray(
						analysis.gameId,
						rows.map((g) => g.id)
					),
					eq(analysis.status, 'done')
				)
			)
			.orderBy(analysis.createdAt)
			.all()
			.map((a) => [a.gameId, a])
	);
	return rows.map(({ moves, username, result, ...g }) => {
		const side = playerSide(g, username);
		return {
			id: g.id,
			databaseId: g.databaseId,
			side,
			opponent: side === 'white' ? g.black : g.white,
			result: resultFor(result, side),
			accuracy: accuracy.get(g.id)?.[side] ?? undefined,
			...lastPosition(moves)
		};
	});
}
