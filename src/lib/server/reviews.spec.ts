import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { openDb } from './db/open';
import { deleteDatabase } from './databases';
import { analysis, database, databaseGame } from './db/schema';
import { storeGames } from './games';
import {
	cancel,
	changeNotes,
	databaseOfReview,
	deleteReview,
	finish,
	getReview,
	inboxCount,
	listInbox,
	listReviewed,
	pass,
	ready,
	requestReview,
	reviewAgain,
	reviewOfGame,
	reviewsOfGame,
	reviewsToPrepare,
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

type Db = ReturnType<typeof openDb>;

const analyse = (db: Db, gameId: string, engineId: string, evals = EVALS) =>
	db
		.insert(analysis)
		.values({ gameId, engineId, engineName: engineId, depth: 18, status: 'done', evals })
		.run();

/** Puts reviews whose game is analysed in the inbox, as the analysis worker does, without lines. */
const prepareAll = (db: Db) => {
	for (const r of reviewsToPrepare(db)) {
		ready(
			db,
			r.id,
			r.targets.map((t) => ({ ...t, lines: null }))
		);
	}
};

/** A game in the database and its review, analysed with `sf` and prepared unless `analysed` is false. */
function setup({ analysed = true, manual = false } = {}) {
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
	const { id } = requestReview(db, {
		gameId,
		databaseId: 'd',
		engineId: 'sf',
		side: 'black',
		manual
	});
	if (analysed) {
		analyse(db, gameId, 'sf');
		prepareAll(db);
	}
	return { db, id, gameId };
}

describe('reviews', () => {
	it('puts an analysed game in the inbox with its critical moments', () => {
		const { db, id, gameId } = setup();
		const r = getReview(db, id)!;
		expect(r).toMatchObject({ gameId, side: 'black', status: 'inbox', engineId: 'sf' });
		expect(r.targets).toEqual([
			expect.objectContaining({ ply: 4, kind: 'mistake', class: 'blunder' })
		]);
		// Asking again gives the review it has.
		expect(
			requestReview(db, { gameId, databaseId: 'd', engineId: 'other', side: 'black', manual: true })
		).toMatchObject({ id, engineId: 'sf' });
		expect(inboxCount(db)).toBe(1);
	});

	it('waits for the game’s analysis with its engine, then to be prepared', () => {
		const { db, id, gameId } = setup({ analysed: false });
		expect(getReview(db, id)).toMatchObject({ status: 'waiting', targets: [] });
		expect(inboxCount(db)).toBe(0);
		analyse(db, gameId, 'other');
		expect(reviewsToPrepare(db)).toEqual([]);
		analyse(db, gameId, 'sf');
		const [r] = reviewsToPrepare(db);
		expect(r).toMatchObject({ id, depth: 18, targets: [{ ply: 4, kind: 'mistake' }] });
		expect(getReview(db, id)!.status).toBe('waiting');
		const lines = { better: [{ pv: ['b8c6'], win: 50 }], refutation: {} };
		ready(
			db,
			id,
			r.targets.map((t) => ({ ...t, lines }))
		);
		expect(getReview(db, id)).toMatchObject({ status: 'inbox', targets: [{ ply: 4, lines }] });
		expect(reviewOfGame(db, gameId)!.id).toBe(id);
		expect(reviewsToPrepare(db)).toEqual([]);
	});

	it('marks a game with nothing critical reviewed once prepared', () => {
		const { db, id, gameId } = setup({ analysed: false });
		// Black keeps the queen: nothing changes hands.
		analyse(
			db,
			gameId,
			'sf',
			EVALS.map(() => cp(0))
		);
		prepareAll(db);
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
	});

	it('keeps games added by hand in the inbox', () => {
		const { db, id } = setup({ manual: true });
		const later = new Date(Date.now() + 15 * 86_400_000);
		expect(listInbox(db, {}, later).map((g) => g.id)).toEqual([id]);
	});

	it('records how each moment went and finishes the review', () => {
		const { db, id } = setup();
		const t = getReview(db, id)!.targets[0];
		const left = setTarget(db, id, t.id, {
			refutation: 'solved',
			better: 'hinted',
			cause: 'threat',
			lesson: 'Look at what attacks the queen.'
		});
		expect(left).toBe(0);
		expect(getReview(db, id)).toMatchObject({ status: 'reviewed' });
		expect(getReview(db, id)!.targets[0]).toMatchObject({
			refutation: 'solved',
			better: 'hinted',
			cause: 'threat',
			lesson: 'Look at what attacks the queen.'
		});
		expect(inboxCount(db)).toBe(0);
		expect(listReviewed(db)).toEqual([expect.objectContaining({ id, targets: 1, result: 'lost' })]);
	});

	it('cancels a review under way, throwing its notes away, but never a finished one', () => {
		const { db, id } = setup();
		changeNotes(db, id, { 0: 'Too fast.', 4: 'Oops.' });
		cancel(db, id);
		expect(getReview(db, id)).toMatchObject({ status: 'inbox', notes: {} });
		changeNotes(db, id, { 4: 'Oops.' });
		finish(db, id);
		cancel(db, id);
		expect(getReview(db, id)!.notes).toEqual({ 4: 'Oops.' });
	});

	it('lists finished reviews with their notes, and finds them by opponent or note', () => {
		const { db, id } = setup();
		// Keys out of order: the first note is the earliest in the game.
		changeNotes(db, id, { '10': 'Lost already.', '4': 'I missed the KNIGHT.' });
		finish(db, id);
		expect(listReviewed(db)).toEqual([
			expect.objectContaining({ id, notes: 2, firstNote: 'I missed the KNIGHT.' })
		]);
		const found = (filter: Parameters<typeof listReviewed>[1]) =>
			listReviewed(db, filter).map((r) => r.id);
		expect(found({ text: 'opp' })).toEqual([id]);
		expect(found({ text: 'knight' })).toEqual([id]);
		expect(found({ text: 'Fan' })).toEqual([]); // that's you
		expect(found({ timeClass: 'blitz', result: 'lost' })).toEqual([id]);
		expect(found({ timeClass: 'rapid' })).toEqual([]);
		expect(found({ text: 'knight', result: 'won' })).toEqual([]);
	});

	it('lists a database’s reviews: those of its games, wherever they were asked for from', () => {
		const { db, id, gameId } = setup();
		finish(db, id);
		const add = (d: string) =>
			db
				.insert(database)
				.values({
					id: d,
					name: d,
					source: 'chesscom',
					username: 'Fan',
					timeClasses: ['blitz'],
					since: '2024-01'
				})
				.run();
		add('shares');
		add('other');
		db.insert(databaseGame).values({ databaseId: 'shares', gameId }).run();
		const found = (databaseId: string) => listReviewed(db, { databaseId }).map((r) => r.id);
		expect(found('d')).toEqual([id]);
		expect(found('shares')).toEqual([id]);
		expect(found('other')).toEqual([]);
		expect(databaseOfReview(db, getReview(db, id)!)).toBe('d');

		// Without the one it came from, it's with the other that has the game.
		deleteDatabase(db, 'd');
		expect(found('shares')).toEqual([id]);
		expect(databaseOfReview(db, getReview(db, id)!)).toBe('shares');
	});

	it('counts notes written with the engine apart, and finds those too', () => {
		const { db, id, gameId } = setup();
		changeNotes(db, id, { '4e': 'Loses to Nxh4.', '4': 'Looked active.', '5e': 'Of course.' });
		finish(db, id);
		const counts = { id, notes: 3, engineNotes: 2 };
		expect(listReviewed(db, { text: 'nxh4' })).toEqual([
			expect.objectContaining({ ...counts, firstNote: 'Looked active.' })
		]);
		expect(reviewsOfGame(db, gameId)).toEqual([expect.objectContaining(counts)]);
	});

	it('leaves out finished reviews with nothing critical, until they have notes', () => {
		const { db, id } = setup({ analysed: false });
		ready(db, id, []);
		expect(getReview(db, id)!.status).toBe('reviewed');
		expect(listReviewed(db)).toEqual([]);
		changeNotes(db, id, { '0': 'A quiet game.' });
		expect(listReviewed(db)).toEqual([
			expect.objectContaining({ id, targets: 0, notes: 1, firstNote: 'A quiet game.' })
		]);
	});

	it('passes on a game: it leaves the inbox, and can still be reviewed later', () => {
		const { db, id, gameId } = setup();
		pass(db, id);
		expect(inboxCount(db)).toBe(0);
		expect(getReview(db, id)).toBeUndefined();
		expect(listReviewed(db)).toEqual([]);
		const later = requestReview(db, {
			gameId,
			databaseId: 'd',
			engineId: 'sf',
			side: 'black',
			manual: true
		});
		prepareAll(db);
		expect(listInbox(db).map((g) => g.id)).toEqual([later.id]);
	});

	it('never passes on a finished review', () => {
		const { db, id } = setup();
		finish(db, id);
		pass(db, id);
		expect(getReview(db, id)!.status).toBe('reviewed');
	});

	it('deletes a finished review with its notes, leaving the game’s others', () => {
		const { db, id, gameId } = setup();
		finish(db, id);
		const again = reviewAgain(db, id)!;
		finish(db, again);
		deleteReview(db, id);
		expect(reviewsOfGame(db, gameId).map((r) => r.id)).toEqual([again]);
		expect(getReview(db, again)!.targets).toHaveLength(1);
		expect(listReviewed(db).map((r) => r.id)).toEqual([again]);
	});

	it('can be deleted while its moments are prepared', () => {
		const { db, id, gameId } = setup({ analysed: false });
		analyse(db, gameId, 'sf');
		const [r] = reviewsToPrepare(db);
		deleteReview(db, id);
		ready(
			db,
			id,
			r.targets.map((t) => ({ ...t, lines: null }))
		);
		expect(reviewsOfGame(db, gameId)).toEqual([]);
	});

	it('cancels reviewing a game again, leaving only the review before', () => {
		const { db, id, gameId } = setup();
		changeNotes(db, id, { 4: 'Oops.' });
		finish(db, id);
		const again = reviewAgain(db, id)!;
		changeNotes(db, again, { 4: 'Again.' });
		expect(cancel(db, again)).toBe(id);
		expect(inboxCount(db)).toBe(0);
		expect(reviewsOfGame(db, gameId)).toEqual([expect.objectContaining({ id, notes: 1 })]);
	});

	it('reviews a game again with the same moments, keeping the review before', () => {
		const { db, id, gameId } = setup();
		// While it's under way, that review is the one to go to.
		expect(reviewAgain(db, id)).toBe(id);
		const t = getReview(db, id)!.targets[0];
		changeNotes(db, id, { 4: 'Thought it was safe.' });
		setTarget(db, id, t.id, {
			refutation: 'solved',
			better: 'solved',
			cause: 'threat',
			lesson: null
		});

		const again = reviewAgain(db, id)!;
		expect(again).not.toBe(id);
		expect(getReview(db, again)).toMatchObject({
			status: 'inbox',
			notes: {},
			targets: [{ ply: 4, kind: 'mistake', cause: null, refutation: null }]
		});
		expect(reviewAgain(db, id)).toBe(again);
		expect(reviewOfGame(db, gameId)!.id).toBe(again);
		expect(reviewsOfGame(db, gameId)).toEqual([
			expect.objectContaining({ id: again, status: 'inbox', notes: 0 }),
			expect.objectContaining({ id, status: 'reviewed', notes: 1 })
		]);
		expect(getReview(db, id)!.targets[0]).toMatchObject({ cause: 'threat' });
		expect(inboxCount(db)).toBe(1);
	});
});
