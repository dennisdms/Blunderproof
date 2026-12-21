import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { Rating } from '../srs';
import { openDb } from './db/open';
import { analysis, database, puzzle, review } from './db/schema';
import { storeGames } from './games';
import { puzzleQueue, puzzleStats, reviewPuzzle } from './puzzles';
import {
	analysed,
	archive,
	getReview,
	inboxCount,
	listArchived,
	listInbox,
	listReviewed,
	nextInInbox,
	requestReview,
	restore,
	reviewOfGame,
	setHunt,
	setTarget
} from './reviews';

const cp = (n: number, pv?: string[]): PositionEval => ({ score: { cp: n }, pv });

// Black (the fan) hangs the queen with 2...Qh4, and White takes it.
const PGN = `[White "Opp"]\n[Black "Fan"]\n[Result "1-0"]\n[TimeControl "180"]\n[Link "L1"]\n[UTCDate "2024.02.12"]\n\n1. e4 e5 2. Nf3 Qh4 3. Nxh4 1-0`;
const EVALS = [
	cp(30, ['e2e4']),
	cp(30, ['e7e5']),
	cp(30, ['g1f3']),
	cp(0, ['b8c6']),
	cp(900, ['f3h4']),
	cp(900, ['b8c6'])
];

/** A game in the database, analysed with `sf` unless `analyse` is false, and its review. */
function setup({ analyse = true, manual = false } = {}) {
	const db = openDb(':memory:');
	db.insert(database)
		.values({
			id: 'd',
			name: 'Fan',
			source: 'chesscom',
			username: 'Fan',
			timeClasses: ['blitz'],
			since: '2024-01'
		})
		.run();
	const [gameId] = storeGames(db, 'd', parseGames(PGN).games, 'chesscom').added;
	if (analyse) {
		db.insert(analysis)
			.values({
				gameId,
				engineId: 'sf',
				engineName: 'SF',
				depth: 18,
				status: 'done',
				evals: EVALS
			})
			.run();
	}
	const { id } = requestReview(db, {
		gameId,
		databaseId: 'd',
		engineId: 'sf',
		side: 'black',
		manual
	});
	return { db, id, gameId };
}

describe('reviews', () => {
	it('puts an analysed game in the inbox with its critical moments', () => {
		const { db, id, gameId } = setup();
		const r = getReview(db, id)!;
		expect(r).toMatchObject({ gameId, side: 'black', status: 'inbox', engineId: 'sf' });
		expect(r.targets).toEqual([
			expect.objectContaining({ ply: 4, kind: 'mistake', class: 'blunder', found: null })
		]);
		// One review per game: asking again gives the one it has.
		expect(
			requestReview(db, { gameId, databaseId: 'd', engineId: 'other', side: 'black', manual: true })
		).toMatchObject({ id, engineId: 'sf' });
		expect(inboxCount(db)).toBe(1);
	});

	it('waits for the game’s analysis with its engine', () => {
		const { db, id, gameId } = setup({ analyse: false });
		expect(getReview(db, id)).toMatchObject({ status: 'waiting', targets: [] });
		expect(inboxCount(db)).toBe(0);
		analysed(db, gameId, 'other', EVALS);
		expect(getReview(db, id)!.status).toBe('waiting');
		analysed(db, gameId, 'sf', EVALS);
		expect(getReview(db, id)).toMatchObject({ status: 'inbox', targets: [{ ply: 4 }] });
		expect(reviewOfGame(db, gameId)!.id).toBe(id);
	});

	it('marks a game with nothing critical reviewed once analysed', () => {
		const { db, id, gameId } = setup({ analyse: false });
		// Black keeps the queen: nothing changes hands.
		analysed(
			db,
			gameId,
			'sf',
			EVALS.map(() => cp(0))
		);
		expect(getReview(db, id)).toMatchObject({ status: 'reviewed', targets: [] });
		expect(inboxCount(db)).toBe(0);
	});

	it('lists the inbox by time control and result, without games left too long', () => {
		const { db, id } = setup();
		expect(listInbox(db).map((g) => [g.id, g.timeClass, g.result])).toEqual([
			[id, 'blitz', 'lost']
		]);
		expect(listInbox(db, { result: 'won' })).toEqual([]);
		expect(listInbox(db, { timeClass: 'rapid' })).toEqual([]);
		const later = new Date(Date.now() + 15 * 86_400_000);
		expect(listInbox(db, {}, later)).toEqual([]);
		expect(inboxCount(db, later)).toBe(0);
		expect(nextInInbox(db, id)).toBeUndefined();
	});

	it('keeps games added by hand in the inbox', () => {
		const { db, id } = setup({ manual: true });
		const later = new Date(Date.now() + 15 * 86_400_000);
		expect(listInbox(db, {}, later).map((g) => g.id)).toEqual([id]);
	});

	it('records the hunt: what was found when, and wrong marks', () => {
		const { db, id } = setup();
		setHunt(db, id, [2], [4, 6]);
		const r = getReview(db, id)!;
		expect(r.targets[0].found).toBe('second');
		expect(r).toMatchObject({ found: 0, wrongMarks: 2 });
	});

	it('makes puzzles of what needed help and finishes the review', () => {
		const { db, id } = setup();
		setHunt(db, id, [4], []);
		const t = getReview(db, id)!.targets[0];
		const left = setTarget(db, id, t.id, {
			refutation: 'solved',
			better: 'hinted',
			cause: 'threat',
			lesson: 'Look at what attacks the queen.'
		});
		expect(left).toBe(0);
		expect(getReview(db, id)).toMatchObject({ status: 'reviewed', found: 1 });
		expect(inboxCount(db)).toBe(0);
		expect(listReviewed(db)).toEqual([
			expect.objectContaining({ id, found: 1, targets: 1, puzzles: 1, result: 'lost' })
		]);
		// Only the better move: the refutation was solved cleanly.
		expect(db.select().from(puzzle).all()).toEqual([
			expect.objectContaining({ kind: 'better', at: 3, solution: 'b8c6', engineId: 'sf' })
		]);

		const [p] = puzzleQueue(db);
		expect(p).toMatchObject({
			moves: ['e4', 'e5', 'Nf3'],
			solution: 'b8c6',
			ply: 4,
			cause: 'threat',
			databaseId: 'd'
		});
		expect(puzzleStats(db)).toMatchObject({ due: 0, unseen: 1, newToday: 1 });
		reviewPuzzle(db, p.id, Rating.Good);
		expect(puzzleStats(db)).toMatchObject({ due: 0, unseen: 0 });
		expect(puzzleQueue(db)).toEqual([]);
	});

	it('makes both puzzles of a mistake you gave up on', () => {
		const { db, id } = setup();
		const t = getReview(db, id)!.targets[0];
		setTarget(db, id, t.id, {
			refutation: 'missed',
			better: 'missed',
			cause: 'rushed',
			lesson: null
		});
		expect(
			db.select({ kind: puzzle.kind, at: puzzle.at, solution: puzzle.solution }).from(puzzle).all()
		).toEqual(
			expect.arrayContaining([
				{ kind: 'better', at: 3, solution: 'b8c6' },
				{ kind: 'refutation', at: 4, solution: 'f3h4' }
			])
		);
	});

	it('archives a game out of the inbox, and puts it back', () => {
		const { db, id } = setup();
		archive(db, id);
		expect(db.select({ status: review.status }).from(review).get()).toEqual({ status: 'archived' });
		expect(listInbox(db)).toEqual([]);
		expect(listArchived(db).map((g) => g.id)).toEqual([id]);
		restore(db, id);
		expect(listInbox(db).map((g) => g.id)).toEqual([id]);
		expect(listArchived(db)).toEqual([]);
	});
});
