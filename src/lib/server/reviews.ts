import { and, asc, count, desc, eq, gte, isNull, or, sql } from 'drizzle-orm';
import type { Color } from 'chessops/types';
import { replay } from '../games';
import type { PositionEval } from '../review';
import { findTargets, resultFor, timeClass, type GameResult, type TimeClass } from '../targets';
import type { Db } from './db/open';
import {
	analysis,
	database,
	game,
	puzzle,
	review,
	reviewTarget,
	type Outcome,
	type ReviewRow,
	type TargetRow
} from './db/schema';
import { openingOf } from './openings';
import { makePuzzles } from './puzzles';

/*
 * Reviews of your games. One is asked for by hand from a game, or for each game a sync brings
 * in when its database reviews new games. It waits for the game's analysis, then sits in the
 * inbox with its critical moments until you review or archive it, and is kept after.
 */

/** Games a database put in the inbox drop out after this long unreviewed. */
export const INBOX_DAYS = 14;

export interface ReviewRequest {
	gameId: string;
	/** The database it's asked for from. */
	databaseId: string | null;
	engineId: string;
	side: Color;
	/** By hand, rather than by a database reviewing new games. */
	manual: boolean;
}

export const reviewOfGame = (db: Db, gameId: string): ReviewRow | undefined =>
	db.select().from(review).where(eq(review.gameId, gameId)).get();

/**
 * Asks for a review of a game; a game already in Review keeps the one it has. It goes to the
 * inbox right away if the game is analysed with the engine, or once it is.
 */
export function requestReview(db: Db, r: ReviewRequest): ReviewRow {
	const had = reviewOfGame(db, r.gameId);
	if (had) return had;
	const row = db
		.insert(review)
		.values({ ...r, status: 'waiting' })
		.returning()
		.get();
	const done = db
		.select({ evals: analysis.evals })
		.from(analysis)
		.where(
			and(
				eq(analysis.gameId, r.gameId),
				eq(analysis.engineId, r.engineId),
				eq(analysis.status, 'done')
			)
		)
		.get();
	if (done) open(db, row, done.evals);
	return reviewOfGame(db, r.gameId)!;
}

/** Hears a game's analysis is done: reviews waiting for it go to the inbox. */
export function analysed(db: Db, gameId: string, engineId: string, evals: PositionEval[]) {
	const waiting = db
		.select()
		.from(review)
		.where(
			and(eq(review.gameId, gameId), eq(review.engineId, engineId), eq(review.status, 'waiting'))
		)
		.all();
	for (const r of waiting) open(db, r, evals);
}

/** Works out a review's critical moments and puts it in the inbox, or done if there are none. */
function open(db: Db, r: ReviewRow, evals: PositionEval[]) {
	const g = db.select({ moves: game.moves }).from(game).where(eq(game.id, r.gameId)).get();
	if (!g) return;
	const targets = findTargets(replay(g.moves).ucis, evals, openingOf(g.moves).bookPlies, r.side);
	const now = new Date();
	db.transaction((tx) => {
		// Nothing critical: there's nothing to do, so it's reviewed already.
		tx.update(review)
			.set(
				targets.length
					? { status: 'inbox', addedAt: now }
					: { status: 'reviewed', addedAt: now, reviewedAt: now }
			)
			.where(eq(review.id, r.id))
			.run();
		if (targets.length) {
			tx.insert(reviewTarget)
				.values(targets.map((t) => ({ reviewId: r.id, ...t })))
				.onConflictDoNothing()
				.run();
		}
	});
}

const inboxSince = (now: Date) => new Date(now.getTime() - INBOX_DAYS * 86_400_000);
const inInbox = (now: Date) =>
	and(
		eq(review.status, 'inbox'),
		or(eq(review.manual, true), gte(review.addedAt, inboxSince(now)))
	);

export interface InboxFilter {
	timeClass?: TimeClass;
	result?: GameResult;
}

const listed = {
	id: review.id,
	gameId: game.id,
	white: game.white,
	black: game.black,
	whiteElo: game.whiteElo,
	blackElo: game.blackElo,
	side: review.side,
	timeControl: game.timeControl,
	gameResult: game.result,
	playedAt: game.playedAt,
	reviewedAt: review.reviewedAt,
	found: review.found,
	databaseName: database.name
};

/** A listed game's time class, and its result for you. */
const withGame = <T extends { timeControl: string | null; gameResult: string; side: Color }>(
	g: T
) => {
	const { gameResult, ...rest } = g;
	return { ...rest, timeClass: timeClass(g.timeControl), result: resultFor(gameResult, g.side) };
};

const select = (db: Db) =>
	db
		.select(listed)
		.from(review)
		.innerJoin(game, eq(game.id, review.gameId))
		.leftJoin(database, eq(database.id, review.databaseId));

const newestPlayed = desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`);

/** Reviews to do, newest games first, filtered; ones a database put there too long ago are left out. */
export function listInbox(db: Db, filter: InboxFilter = {}, now = new Date()) {
	return select(db)
		.where(inInbox(now))
		.orderBy(newestPlayed)
		.all()
		.map((g) => withGame(g))
		.filter(
			(g) =>
				(!filter.timeClass || g.timeClass === filter.timeClass) &&
				(!filter.result || g.result === filter.result)
		);
}

export const inboxCount = (db: Db, now = new Date()) =>
	db.select({ n: count() }).from(review).where(inInbox(now)).get()?.n ?? 0;

/** Finished reviews, latest first, with how many moments each had and puzzles it made. */
export function listReviewed(db: Db) {
	const rows = select(db)
		.where(eq(review.status, 'reviewed'))
		.orderBy(desc(review.reviewedAt))
		.all()
		.map((g) => withGame(g));
	const counts = (table: 'targets' | 'puzzles') =>
		new Map(
			(table === 'targets'
				? db
						.select({ id: reviewTarget.reviewId, n: count() })
						.from(reviewTarget)
						.groupBy(reviewTarget.reviewId)
				: db
						.select({ id: review.id, n: count() })
						.from(puzzle)
						.innerJoin(reviewTarget, eq(reviewTarget.id, puzzle.targetId))
						.innerJoin(review, eq(review.id, reviewTarget.reviewId))
						.groupBy(review.id)
			)
				.all()
				.map((r) => [r.id, r.n])
		);
	const targets = counts('targets');
	const puzzles = counts('puzzles');
	return rows.map((r) => ({
		...r,
		targets: targets.get(r.id) ?? 0,
		puzzles: puzzles.get(r.id) ?? 0
	}));
}

/** Archived reviews, newest games first. */
export const listArchived = (db: Db) =>
	select(db)
		.where(eq(review.status, 'archived'))
		.orderBy(newestPlayed)
		.all()
		.map((g) => withGame(g));

/** A review with its critical moments and the evals they came from. */
export function getReview(db: Db, id: string) {
	const r = db.select().from(review).where(eq(review.id, id)).get();
	if (!r) return undefined;
	const targets = db
		.select()
		.from(reviewTarget)
		.where(eq(reviewTarget.reviewId, id))
		.orderBy(asc(reviewTarget.ply))
		.all();
	const a = db
		.select({ evals: analysis.evals, status: analysis.status })
		.from(analysis)
		.where(and(eq(analysis.gameId, r.gameId), eq(analysis.engineId, r.engineId)))
		.get();
	return { ...r, targets, evals: a?.status === 'done' ? a.evals : undefined };
}

export const setNotes = (db: Db, id: string, notes: Record<string, string>) =>
	db.update(review).set({ notes }).where(eq(review.id, id)).run();

/**
 * Records the hunt: the plies you marked on your first look and on your second. Each critical
 * moment is found on the first, the second, or not at all.
 */
export function setHunt(db: Db, id: string, first: number[], second: number[]) {
	const targets = db.select().from(reviewTarget).where(eq(reviewTarget.reviewId, id)).all();
	const plies = new Set(targets.map((t) => t.ply));
	db.transaction((tx) => {
		for (const t of targets) {
			const found = first.includes(t.ply)
				? 'first'
				: second.includes(t.ply)
					? 'second'
					: 'revealed';
			tx.update(reviewTarget).set({ found }).where(eq(reviewTarget.id, t.id)).run();
		}
		tx.update(review)
			.set({
				found: targets.filter((t) => first.includes(t.ply)).length,
				wrongMarks: new Set([...first, ...second].filter((p) => !plies.has(p))).size
			})
			.where(eq(review.id, id))
			.run();
	});
}

export interface TargetResult {
	refutation: Outcome | null;
	better: Outcome;
	cause: TargetRow['cause'];
	lesson: string | null;
}

/**
 * Records how a critical moment went and why, makes puzzles of the parts you needed help with,
 * and marks the review done once every moment is.
 */
export function setTarget(db: Db, id: string, targetId: number, result: TargetResult) {
	const r = getReview(db, id);
	const t = r?.targets.find((t) => t.id === targetId);
	if (!r || !t) return undefined;
	db.transaction((tx) => {
		tx.update(reviewTarget)
			.set({ ...result, refutation: t.kind === 'mistake' ? result.refutation : null })
			.where(eq(reviewTarget.id, targetId))
			.run();
		if (r.evals) {
			makePuzzles(tx, { ...t, ...result, gameId: r.gameId, engineId: r.engineId }, r.evals);
		}
	});
	const left = db
		.select({ n: count() })
		.from(reviewTarget)
		.where(and(eq(reviewTarget.reviewId, id), isNull(reviewTarget.cause)))
		.get()!.n;
	if (left === 0) finish(db, id);
	return left;
}

/** Marks a review done: it leaves the inbox and is kept. */
export const finish = (db: Db, id: string) =>
	db
		.update(review)
		.set({ status: 'reviewed', reviewedAt: new Date() })
		.where(eq(review.id, id))
		.run();

/** Takes a game out of the inbox without reviewing it. */
export const archive = (db: Db, id: string) =>
	db
		.update(review)
		.set({ status: 'archived' })
		.where(and(eq(review.id, id), eq(review.status, 'inbox')))
		.run();

/** Puts an archived game back in the inbox, as if just added. */
export const restore = (db: Db, id: string) =>
	db
		.update(review)
		.set({ status: 'inbox', addedAt: new Date() })
		.where(and(eq(review.id, id), eq(review.status, 'archived')))
		.run();

/** The review in the inbox after `id`, or the first if it's the last. */
export function nextInInbox(db: Db, id: string): string | undefined {
	const ids = listInbox(db).map((g) => g.id);
	const others = ids.filter((i) => i !== id);
	if (others.length === 0) return undefined;
	const at = ids.indexOf(id);
	return at === -1 ? others[0] : (ids[at + 1] ?? others[0]);
}
