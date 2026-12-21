import { and, asc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { whiteWin, type PositionEval } from '../review';
import { newCard, scheduler, shuffle, State, type Card, type Grade } from '../srs';
import { fromCard, toCard } from './cards';
import type { Db } from './db/open';
import { game, puzzle, puzzleLog, review, reviewTarget, type Outcome } from './db/schema';
import { getSetting } from './settings';

/*
 * Puzzles from your own games: the moments a review showed you needed help with, the move you
 * should have played and how to punish your mistake, on an FSRS schedule in one queue.
 */

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

interface Reviewed {
	id: number;
	gameId: string;
	ply: number;
	kind: 'mistake' | 'missed';
	refutation: Outcome | null;
	better: Outcome;
	engineId: string;
}

/**
 * Makes puzzles of a reviewed moment's parts you didn't solve cleanly: the better move, from the
 * position before yours, and for a mistake, its refutation, from the position after it.
 */
export function makePuzzles(db: Db | Tx, t: Reviewed, evals: PositionEval[]) {
	const parts = [
		{ kind: 'better' as const, at: t.ply - 1, outcome: t.better },
		...(t.kind === 'mistake'
			? [{ kind: 'refutation' as const, at: t.ply, outcome: t.refutation }]
			: [])
	];
	const now = new Date();
	for (const p of parts) {
		const e = evals[p.at];
		const solution = e?.pv?.[0];
		const bestWin = e && whiteWin(e);
		if (p.outcome === 'solved' || !p.outcome || !solution || bestWin === undefined) continue;
		db.insert(puzzle)
			.values({
				gameId: t.gameId,
				targetId: t.id,
				kind: p.kind,
				at: p.at,
				solution,
				bestWin,
				engineId: t.engineId,
				...fromCard(newCard(now))
			})
			.onConflictDoNothing()
			.run();
	}
}

const startOfDay = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate());

/** New puzzles introduced today, i.e. tried for the first time since local midnight. */
function newSeenToday(db: Db, now: Date): number {
	const row = db
		.select({ n: sql<number>`count(distinct ${puzzleLog.puzzleId})` })
		.from(puzzleLog)
		.where(and(eq(puzzleLog.state, State.New), gte(puzzleLog.review, startOfDay(now))))
		.get();
	return row?.n ?? 0;
}

export interface PuzzleStats {
	due: number;
	unseen: number;
	newToday: number;
	nextDue?: Date;
	perDay: number;
}

export function puzzleStats(db: Db, now = new Date()): PuzzleStats {
	const rows = db.select({ state: puzzle.state, due: puzzle.due }).from(puzzle).all();
	const seen = rows.filter((r) => r.state !== State.New);
	const due = seen.filter((r) => r.due <= now).length;
	const unseen = rows.length - seen.length;
	const upcoming = seen.filter((r) => r.due > now).map((r) => r.due.getTime());
	const perDay = getSetting(db, 'puzzlesPerDay');
	return {
		due,
		unseen,
		newToday: Math.min(unseen, Math.max(0, perDay - newSeenToday(db, now))),
		nextDue: due === 0 && upcoming.length ? new Date(Math.min(...upcoming)) : undefined,
		perDay
	};
}

export interface PuzzleItem {
	id: string;
	kind: 'better' | 'refutation';
	/** The game's moves up to the position. */
	moves: string[];
	solution: string;
	bestWin: number;
	engineId: string;
	card: Card;
	gameId: string;
	white: string;
	black: string;
	databaseId: string | null;
	/** The ply of the move the puzzle comes from, and why it went wrong. */
	ply: number;
	cause: string | null;
	lesson: string | null;
}

/** Puzzles to do, shuffled: those due plus today's allowance of new ones, oldest first. */
export function puzzleQueue(db: Db, now = new Date()): PuzzleItem[] {
	const select = () =>
		db
			.select({
				row: puzzle,
				moves: game.moves,
				white: game.white,
				black: game.black,
				databaseId: review.databaseId,
				ply: reviewTarget.ply,
				cause: reviewTarget.cause,
				lesson: reviewTarget.lesson
			})
			.from(puzzle)
			.innerJoin(game, eq(game.id, puzzle.gameId))
			.leftJoin(reviewTarget, eq(reviewTarget.id, puzzle.targetId))
			.leftJoin(review, eq(review.id, reviewTarget.reviewId));
	const due = select()
		.where(and(ne(puzzle.state, State.New), lte(puzzle.due, now)))
		.all();
	const fresh = select()
		.where(eq(puzzle.state, State.New))
		.orderBy(asc(puzzle.createdAt))
		.limit(puzzleStats(db, now).newToday)
		.all();
	return shuffle([...due, ...fresh]).map(({ row, moves, ...from }) => ({
		id: row.id,
		kind: row.kind,
		moves: moves.slice(0, row.at),
		solution: row.solution,
		bestWin: row.bestWin,
		engineId: row.engineId,
		card: toCard(row),
		gameId: row.gameId,
		...from,
		ply: from.ply ?? (row.kind === 'better' ? row.at + 1 : row.at)
	}));
}

/** Records a try at a puzzle and returns its new schedule. */
export function reviewPuzzle(db: Db, id: string, grade: Grade, now = new Date()) {
	const row = db.select().from(puzzle).where(eq(puzzle.id, id)).get();
	if (!row) return undefined;
	const { card: next, log } = scheduler.next(toCard(row), now, grade);
	db.transaction((tx) => {
		tx.update(puzzle).set(fromCard(next)).where(eq(puzzle.id, id)).run();
		tx.insert(puzzleLog)
			.values({
				puzzleId: id,
				rating: log.rating,
				state: log.state,
				due: log.due,
				stability: log.stability,
				difficulty: log.difficulty,
				scheduledDays: log.scheduled_days,
				learningSteps: log.learning_steps,
				review: log.review
			})
			.run();
	});
	return next;
}
