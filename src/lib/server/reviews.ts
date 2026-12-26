import { and, asc, count, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Color } from 'chessops/types';
import { matches, type GameFilter } from '../game-filter';
import { replay } from '../games';
import type { PositionEval } from '../review';
import { findTargets, resultFor, timeClass, type MomentLines, type Target } from '../targets';
import type { Db } from './db/open';
import {
	analysis,
	database,
	game,
	review,
	reviewTarget,
	type Outcome,
	type ReviewRow,
	type TargetRow
} from './db/schema';
import { openingOf } from './openings';

/*
 * Reviews of your games. One is asked for by hand from a game, or for each game a sync brings
 * in when its database reviews new games. It waits for the game's analysis and its moments'
 * lines, then sits in the inbox until you review or archive it, and is kept after. A game can
 * be reviewed again; the earlier reviews are kept beside the new one.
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

/** A game's latest review. */
export const reviewOfGame = (db: Db, gameId: string): ReviewRow | undefined =>
	db
		.select()
		.from(review)
		.where(eq(review.gameId, gameId))
		.orderBy(desc(review.addedAt), desc(sql`rowid`))
		.get();

/** A game's reviews, latest first, with how many moments and notes each has. */
export function reviewsOfGame(db: Db, gameId: string) {
	return db
		.select({
			id: review.id,
			status: review.status,
			found: review.found,
			addedAt: review.addedAt,
			reviewedAt: review.reviewedAt,
			notes: review.notes,
			targets: count(reviewTarget.id)
		})
		.from(review)
		.leftJoin(reviewTarget, eq(reviewTarget.reviewId, review.id))
		.where(eq(review.gameId, gameId))
		.groupBy(review.id)
		.orderBy(desc(review.addedAt), desc(sql`${review}.rowid`))
		.all()
		.map((r) => ({ ...r, notes: Object.keys(r.notes).length }));
}

/**
 * Asks for a review of a game; a game already in Review keeps the one it has. It waits until
 * the game is analysed with the engine and its moments' lines are worked out.
 */
export function requestReview(db: Db, r: ReviewRequest): ReviewRow {
	const had = reviewOfGame(db, r.gameId);
	if (had) return had;
	return db
		.insert(review)
		.values({ ...r, status: 'waiting' })
		.returning()
		.get();
}

/**
 * Starts the game of review `id` over: a new review with the same moments and their lines, in
 * the inbox, with nothing found or noted yet. A game already being reviewed keeps that review.
 * Returns the review to go to, or nothing if `id` isn't a review with moments.
 */
export function reviewAgain(db: Db, id: string): string | undefined {
	const r = db.select().from(review).where(eq(review.id, id)).get();
	if (!r) return undefined;
	const open = db
		.select({ id: review.id })
		.from(review)
		.where(and(eq(review.gameId, r.gameId), inArray(review.status, ['waiting', 'inbox'])))
		.get();
	if (open) return open.id;
	const targets = db.select().from(reviewTarget).where(eq(reviewTarget.reviewId, id)).all();
	if (targets.length === 0) return undefined;
	return db.transaction((tx) => {
		const again = tx
			.insert(review)
			.values({
				gameId: r.gameId,
				databaseId: r.databaseId,
				engineId: r.engineId,
				side: r.side,
				manual: true,
				status: 'inbox'
			})
			.returning({ id: review.id })
			.get();
		tx.insert(reviewTarget)
			.values(
				targets.map((t) => ({
					reviewId: again.id,
					ply: t.ply,
					kind: t.kind,
					class: t.class,
					loss: t.loss,
					lines: t.lines
				}))
			)
			.run();
		return again.id;
	});
}

/** A waiting review whose game is analysed: what's needed to work out its moments' lines. */
export interface ReviewToPrepare {
	id: string;
	gameId: string;
	engineId: string;
	/** The analysis's depth, to search the lines as deep. */
	depth: number;
	moves: string[];
	evals: PositionEval[];
	targets: Target[];
}

/** Waiting reviews whose game is analysed with their engine, oldest first. */
export function reviewsToPrepare(db: Db): ReviewToPrepare[] {
	return db
		.select({
			id: review.id,
			gameId: review.gameId,
			engineId: review.engineId,
			side: review.side,
			depth: analysis.depth,
			moves: game.moves,
			evals: analysis.evals
		})
		.from(review)
		.innerJoin(
			analysis,
			and(
				eq(analysis.gameId, review.gameId),
				eq(analysis.engineId, review.engineId),
				eq(analysis.status, 'done')
			)
		)
		.innerJoin(game, eq(game.id, review.gameId))
		.where(eq(review.status, 'waiting'))
		.orderBy(asc(review.addedAt))
		.all()
		.map(({ side, ...r }) => ({
			...r,
			targets: findTargets(replay(r.moves).ucis, r.evals, openingOf(r.moves).bookPlies, side)
		}));
}

/**
 * Puts a prepared review in the inbox with its moments, or with none, straight to the reviewed
 * ones: there's nothing to do.
 */
export function ready(db: Db, id: string, targets: (Target & { lines: MomentLines | null })[]) {
	const now = new Date();
	db.transaction((tx) => {
		tx.update(review)
			.set(
				targets.length
					? { status: 'inbox', addedAt: now }
					: { status: 'reviewed', addedAt: now, reviewedAt: now }
			)
			.where(and(eq(review.id, id), eq(review.status, 'waiting')))
			.run();
		if (targets.length) {
			tx.insert(reviewTarget)
				.values(targets.map((t) => ({ reviewId: id, ...t })))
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
	addedAt: review.addedAt,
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
export function listInbox(db: Db, filter: GameFilter = {}, now = new Date()) {
	return select(db)
		.where(inInbox(now))
		.orderBy(newestPlayed)
		.all()
		.map((g) => withGame(g))
		.filter((g) => matches(filter, g));
}

export const inboxCount = (db: Db, now = new Date()) =>
	db.select({ n: count() }).from(review).where(inInbox(now)).get()?.n ?? 0;

/** How much of a review's first note its listing carries. */
const EXCERPT = 200;

export interface ReviewedFilter extends GameFilter {
	/** Found in the opponent's name or in a note, in any case. */
	text?: string;
}

/**
 * Finished reviews, latest first, filtered, with how many moments and notes each has and how its
 * first note starts. Games marked reviewed because nothing in them was critical are left out,
 * unless you wrote notes on them.
 */
export function listReviewed(db: Db, filter: ReviewedFilter = {}) {
	const targets = db
		.select({ id: reviewTarget.reviewId, n: count().as('n') })
		.from(reviewTarget)
		.groupBy(reviewTarget.reviewId)
		.as('targets');
	const text = filter.text?.toLowerCase();
	return db
		.select({ ...listed, notes: review.notes, targets: sql<number>`coalesce(${targets.n}, 0)` })
		.from(review)
		.innerJoin(game, eq(game.id, review.gameId))
		.leftJoin(database, eq(database.id, review.databaseId))
		.leftJoin(targets, eq(targets.id, review.id))
		.where(eq(review.status, 'reviewed'))
		.orderBy(desc(review.reviewedAt))
		.all()
		.map((r) => {
			// By ply, the note on the whole game first.
			const notes = Object.entries(r.notes)
				.sort(([a], [b]) => Number(a) - Number(b))
				.map(([, note]) => note);
			return { game: withGame(r), notes };
		})
		.filter(({ game: g, notes }) => {
			if (g.targets === 0 && notes.length === 0) return false;
			if (!matches(filter, g)) return false;
			if (!text) return true;
			const opponent = g.side === 'white' ? g.black : g.white;
			return [opponent, ...notes].some((s) => s.toLowerCase().includes(text));
		})
		.map(({ game: g, notes }) => ({
			...g,
			notes: notes.length,
			firstNote: notes[0]?.trim().slice(0, EXCERPT)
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
 * Records how a critical moment went and why, and marks the review done once every moment is.
 */
export function setTarget(db: Db, id: string, targetId: number, result: TargetResult) {
	const t = getReview(db, id)?.targets.find((t) => t.id === targetId);
	if (!t) return undefined;
	db.update(reviewTarget)
		.set({ ...result, refutation: t.kind === 'mistake' ? result.refutation : null })
		.where(eq(reviewTarget.id, targetId))
		.run();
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

/** Throws away the notes of a review under way; it stays in the inbox. */
export const cancel = (db: Db, id: string) =>
	db
		.update(review)
		.set({ notes: {} })
		.where(and(eq(review.id, id), eq(review.status, 'inbox')))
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
