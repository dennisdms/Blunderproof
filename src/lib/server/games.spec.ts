import { describe, expect, it } from 'vitest';
import { addAccount } from './accounts';
import { openDb } from './db/open';
import { getGame, importPgn, listGames, setSide, sideOf } from './games';

const pgn = (white: string, black: string, moves = '1. e4 e5 *') =>
	`[White "${white}"]\n[Black "${black}"]\n[Date "2024.01.0${white.length}"]\n\n${moves}`;

describe('games', () => {
	it('imports games once', () => {
		const db = openDb(':memory:');
		const text = [pgn('alice', 'bob'), pgn('carol', 'dave')].join('\n\n');
		expect(importPgn(db, text)).toEqual({ imported: 2, known: 0, errors: [] });
		expect(importPgn(db, text)).toEqual({ imported: 0, known: 2, errors: [] });
		expect(listGames(db).total).toBe(2);
	});

	it('treats the same game from its link as one game', () => {
		const db = openDb(':memory:');
		const link = '[Link "https://www.chess.com/game/live/1"]\n';
		importPgn(db, link + pgn('alice', 'bob'));
		expect(importPgn(db, link + pgn('alice', 'bob', '1. e4 e5 2. Nf3 *')).imported).toBe(0);
	});

	it('knows your games and sees them from your side; others from White unless chosen', () => {
		const db = openDb(':memory:');
		importPgn(db, [pgn('alice', 'Bob'), pgn('carol', 'dave')].join('\n\n'));
		expect(listGames(db, { mine: true }).games).toEqual([]);

		addAccount(db, 'chesscom', 'bob');
		const mine = listGames(db, { mine: true }).games;
		expect(mine).toMatchObject([{ white: 'alice', side: 'black', mine: true }]);

		const other = listGames(db).games.find((g) => g.white === 'carol')!;
		expect(other).toMatchObject({ side: 'white', mine: false });
		setSide(db, other.id, 'black');
		expect(getGame(db, other.id)?.side).toBe('black');
	});

	it('filters by player name', () => {
		const db = openDb(':memory:');
		importPgn(db, [pgn('alice', 'bob'), pgn('carol', 'dave_x')].join('\n\n'));
		expect(listGames(db, { player: 'DAVE' }).games.map((g) => g.white)).toEqual(['carol']);
		expect(listGames(db, { player: '_' }).games.map((g) => g.white)).toEqual(['carol']);
		expect(listGames(db, { player: '%' }).games).toEqual([]);
	});
});

describe('sideOf', () => {
	const g = { side: null, white: 'Hikaru', black: 'Magnus', player: null };
	it('sees your games from your side, then the imported player’s, then White’s', () => {
		expect(sideOf({ ...g, black: 'me' }, ['me'])).toBe('black');
		expect(sideOf({ ...g, player: 'magnus' }, ['me'])).toBe('black');
		expect(sideOf({ ...g, white: 'me', player: 'magnus' }, ['me'])).toBe('white');
		expect(sideOf(g, [])).toBe('white');
		expect(sideOf({ ...g, side: 'black' }, [])).toBe('black');
	});
});
