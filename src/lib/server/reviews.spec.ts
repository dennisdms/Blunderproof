import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { Rating } from '../srs';
import { openDb } from './db/open';
import { analysis, database, puzzle, review } from './db/schema';
import { storeGames } from './games';
import { puzzleQueue, puzzleStats, reviewPuzzle } from './puzzles';
import {
	addToInbox,
	archive,
	getReview,
	inboxCount,
	listInbox,
	nextInInbox,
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

function setup() {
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
	const [id] = storeGames(db, 'd', parseGames(PGN).games, 'chesscom').added;
	db.insert(analysis)
		.values({
			gameId: id,
			engineId: 'sf',
			engineName: 'SF',
			depth: 18,
			status: 'done',
			evals: EVALS
		})
		.run();
	addToInbox(db, id, 'd', 'sf', EVALS);
	return { db, id };
}

describe('reviews', () => {
	it('puts an analysed game in the inbox with its critical moments', () => {
		const { db, id } = setup();
		const r = getReview(db, id)!;
		expect(r).toMatchObject({ side: 'black', status: 'inbox', engineId: 'sf' });
		expect(r.targets).toEqual([
			expect.objectContaining({ ply: 4, kind: 'mistake', class: 'blunder', found: null })
		]);
		// Once only: analysing it again doesn't put it back.
		addToInbox(db, id, 'd', 'other', EVALS);
		expect(getReview(db, id)!.engineId).toBe('sf');
		expect(inboxCount(db)).toBe(1);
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

	it('archives a game out of the inbox', () => {
		const { db, id } = setup();
		archive(db, id);
		expect(db.select({ status: review.status }).from(review).get()).toEqual({ status: 'archived' });
		expect(listInbox(db)).toEqual([]);
	});
});
