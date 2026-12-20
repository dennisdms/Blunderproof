import { and, asc, count, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import type { Color } from 'chessops/types';
import { replay } from '../games';
import type { PositionEval } from '../review';
import { findTargets, resultFor, timeClass, type GameResult, type TimeClass } from '../targets';
import type { Db } from './db/open';
import {
	analysis,
	database,
	game,
	review,
	reviewTarget,
	type Outcome,
	type TargetRow
} from './db/schema';
import { sideOf } from './games';
import { openingOf } from './openings';
import { makePuzzles } from './puzzles';

/*
 * Review: games a sync brought in wait in an inbox once analysed, each with its critical
 * moments worked out from the analysis. Reviewing one records what you found, how you did at
 * each moment and why it went wrong; the moments you needed help with become puzzles.
 */

/** Games unreviewed this long drop out of the inbox. */
export const INBOX_DAYS = 14;

/** Puts an analysed game from a database in the inbox, unless it's been in Review already. */
export function addToInbox(
	db: Db,
	gameId: string,
	databaseId: string,
	engineId: string,
	evals: PositionEval[]
) {
	const d = db
		.select({ username: database.username })
		.from(database)
		.where(eq(database.id, databaseId))
		.get();
	const g = db.select().from(game).where(eq(game.id, gameId)).get();
	if (!d || !g) return;
	const side = sideOf(g, d.username);
	const targets = findTargets(replay(g.moves).ucis, evals, openingOf(g.moves).bookPlies, side);
	db.transaction((tx) => {
		const added = tx
			.insert(review)
			.values({ gameId, databaseId, engineId, side, status: 'inbox' })
			.onConflictDoNothing()
			.run();
		if (added.changes && targets.length) {
			tx.insert(reviewTarget)
				.values(targets.map((t) => ({ gameId, ...t })))
				.run();
		}
	});
}

const inboxSince = (now: Date) => new Date(now.getTime() - INBOX_DAYS * 86_400_000);

export interface InboxFilter {
	timeClass?: TimeClass;
	result?: GameResult;
}

export interface InboxGame {
	id: string;
	white: string;
	black: string;
	whiteElo: number | null;
	blackElo: number | null;
	side: Color;
	timeControl: string | null;
	timeClass?: TimeClass;
	result?: GameResult;
	playedAt: Date | null;
	databaseName: string | null;
}

/** Unreviewed games newest first, filtered; games in the inbox too long are left out. */
export function listInbox(db: Db, filter: InboxFilter = {}, now = new Date()): InboxGame[] {
	return db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			side: review.side,
			timeControl: game.timeControl,
			gameResult: game.result,
			playedAt: game.playedAt,
			databaseName: database.name
		})
		.from(review)
		.innerJoin(game, eq(game.id, review.gameId))
		.leftJoin(database, eq(database.id, review.databaseId))
		.where(and(eq(review.status, 'inbox'), gte(review.addedAt, inboxSince(now))))
		.orderBy(desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`))
		.all()
		.map(({ gameResult, ...g }) => ({
			...g,
			timeClass: timeClass(g.timeControl),
			result: resultFor(gameResult, g.side)
		}))
		.filter(
			(g) =>
				(!filter.timeClass || g.timeClass === filter.timeClass) &&
				(!filter.result || g.result === filter.result)
		);
}

export const inboxCount = (db: Db, now = new Date()) =>
	db
		.select({ n: count() })
		.from(review)
		.where(and(eq(review.status, 'inbox'), gte(review.addedAt, inboxSince(now))))
		.get()?.n ?? 0;

/** A game in Review with its critical moments and the evals they came from. */
export function getReview(db: Db, gameId: string) {
	const r = db.select().from(review).where(eq(review.gameId, gameId)).get();
	if (!r) return undefined;
	const targets = db
		.select()
		.from(reviewTarget)
		.where(eq(reviewTarget.gameId, gameId))
		.orderBy(asc(reviewTarget.ply))
		.all();
	const a = db
		.select({ evals: analysis.evals, status: analysis.status, depth: analysis.depth })
		.from(analysis)
		.where(and(eq(analysis.gameId, gameId), eq(analysis.engineId, r.engineId)))
		.get();
	return { ...r, targets, evals: a?.status === 'done' ? a.evals : undefined };
}

export const setNotes = (db: Db, gameId: string, notes: Record<string, string>) =>
	db.update(review).set({ notes }).where(eq(review.gameId, gameId)).run();

/**
 * Records the hunt: the plies you marked on your first look and on your second. Each critical
 * moment is found on the first, the second, or not at all.
 */
export function setHunt(db: Db, gameId: string, first: number[], second: number[]) {
	const targets = db.select().from(reviewTarget).where(eq(reviewTarget.gameId, gameId)).all();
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
			.where(eq(review.gameId, gameId))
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
 * and marks the game reviewed once every moment is done.
 */
export function setTarget(db: Db, gameId: string, targetId: number, result: TargetResult) {
	const r = getReview(db, gameId);
	const t = r?.targets.find((t) => t.id === targetId);
	if (!r || !t) return undefined;
	db.transaction((tx) => {
		tx.update(reviewTarget)
			.set({ ...result, refutation: t.kind === 'mistake' ? result.refutation : null })
			.where(eq(reviewTarget.id, targetId))
			.run();
		if (r.evals) makePuzzles(tx, { ...t, ...result, gameId, engineId: r.engineId }, r.evals);
	});
	const left = db
		.select({ n: count() })
		.from(reviewTarget)
		.where(and(eq(reviewTarget.gameId, gameId), isNull(reviewTarget.cause)))
		.get()!.n;
	if (left === 0) finish(db, gameId);
	return left;
}

/** Marks a game reviewed: it leaves the inbox. */
export const finish = (db: Db, gameId: string) =>
	db
		.update(review)
		.set({ status: 'reviewed', reviewedAt: new Date() })
		.where(eq(review.gameId, gameId))
		.run();

/** Takes a game out of the inbox without reviewing it. */
export const archive = (db: Db, gameId: string) =>
	db
		.update(review)
		.set({ status: 'archived' })
		.where(and(eq(review.gameId, gameId), eq(review.status, 'inbox')))
		.run();

/** The game in the inbox after `gameId`, or the first if it's the last. */
export function nextInInbox(db: Db, gameId: string): string | undefined {
	const ids = listInbox(db).map((g) => g.id);
	const others = ids.filter((id) => id !== gameId);
	if (others.length === 0) return undefined;
	const at = ids.indexOf(gameId);
	return at === -1 ? others[0] : (ids[at + 1] ?? others[0]);
}

/** The database a game is opened in, for links to it. */
export function homeOf(db: Db, gameId: string): string | undefined {
	return (
		db.select({ databaseId: review.databaseId }).from(review).where(eq(review.gameId, gameId)).get()
			?.databaseId ?? undefined
	);
}
