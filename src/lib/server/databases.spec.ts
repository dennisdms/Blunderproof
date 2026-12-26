import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import { deleteDatabase, hasGame, listDatabases } from './databases';
import { openDb } from './db/open';
import { analysis, database, game } from './db/schema';
import { getGame, listGames, playerSide, setSide, sideOf, storeGames } from './games';

const pgn = (white: string, black: string, link: string, moves = '1. e4 e5 *') =>
	`[White "${white}"]\n[Black "${black}"]\n[Link "${link}"]\n[Date "2024.01.0${link.length % 9}"]\n\n${moves}`;

function setup() {
	const db = openDb(':memory:');
	const add = (id: string, username: string) =>
		db
			.insert(database)
			.values({
				id,
				name: username,
				source: 'chesscom',
				username,
				timeClasses: ['blitz'],
				since: '2024-01'
			})
			.run();
	add('h', 'Hikaru');
	add('m', 'Magnus');
	const store = (id: string, ...games: string[]) =>
		storeGames(db, id, parseGames(games.join('\n\n')).games, 'chesscom');
	return { db, store };
}

describe('databases', () => {
	it('stores a game once, however many databases have it', () => {
		const { db, store } = setup();
		expect(store('h', pgn('Hikaru', 'Magnus', 'L1'), pgn('X', 'Hikaru', 'L2'))).toMatchObject({
			imported: 2,
			known: 0
		});
		expect(store('h', pgn('Hikaru', 'Magnus', 'L1'))).toMatchObject({
			imported: 0,
			known: 1,
			added: []
		});
		expect(store('m', pgn('Hikaru', 'Magnus', 'L1'))).toMatchObject({ imported: 1, known: 0 });
		expect(db.select().from(game).all()).toHaveLength(2);
		expect(listDatabases(db).map((d) => [d.name, d.games])).toEqual([
			['Hikaru', 2],
			['Magnus', 1]
		]);
	});

	it('lists a database’s games from its player’s side, filtered by opponent', () => {
		const { db, store } = setup();
		store('h', pgn('Hikaru', 'Magnus', 'L1'), pgn('Anish_G', 'Hikaru', 'L2'));
		store('m', pgn('Hikaru', 'Magnus', 'L1'));
		expect(
			listGames(db, 'h', 'hikaru')
				.games.map((g) => g.side)
				.sort()
		).toEqual(['black', 'white']);
		expect(listGames(db, 'm', 'Magnus').games).toMatchObject([{ side: 'black' }]);
		expect(listGames(db, 'h', 'Hikaru', { opponent: 'anish' }).games).toMatchObject([
			{ white: 'Anish_G' }
		]);
		// The player's own name isn't an opponent, and wildcards are taken literally.
		expect(listGames(db, 'h', 'Hikaru', { opponent: 'hikaru' }).games).toEqual([]);
		expect(listGames(db, 'h', 'Hikaru', { opponent: '%' }).games).toEqual([]);
		expect(listGames(db, 'h', 'Hikaru', { opponent: '_G' }).total).toBe(1);
	});

	it('deletes a database with the games no other database has, and their analyses', () => {
		const { db, store } = setup();
		store('h', pgn('Hikaru', 'Magnus', 'L1'), pgn('X', 'Hikaru', 'L2'));
		store('m', pgn('Hikaru', 'Magnus', 'L1'));
		const lone = getGame(
			db,
			listGames(db, 'h', 'Hikaru', { opponent: 'X' }).games[0].id,
			'Hikaru'
		)!;
		db.insert(analysis)
			.values({ gameId: lone.id, engineId: 'sf', engineName: 'SF', depth: 18, status: 'done' })
			.run();
		deleteDatabase(db, 'h');
		expect(db.select({ white: game.white }).from(game).all()).toEqual([{ white: 'Hikaru' }]);
		expect(db.select().from(analysis).all()).toEqual([]);
		expect(hasGame(db, 'm', db.select().from(game).get()!.id)).toBe(true);
	});

	it('turns the board to a chosen side, but the player’s stays theirs', () => {
		const { db, store } = setup();
		store('h', pgn('Hikaru', 'Magnus', 'L1'));
		const [g] = listGames(db, 'h', 'Hikaru').games;
		setSide(db, g.id, 'black');
		expect(getGame(db, g.id, 'Hikaru')?.side).toBe('black');
		expect(listGames(db, 'h', 'Hikaru').games).toMatchObject([{ side: 'white' }]);
	});
});

describe('playerSide', () => {
	const g = { white: 'Hikaru', black: 'Magnus' };
	it('is the player’s, else White; the board can be seen from the other', () => {
		expect(playerSide(g, 'magnus')).toBe('black');
		expect(playerSide(g, 'Hikaru')).toBe('white');
		expect(playerSide(g, 'someone')).toBe('white');
		expect(sideOf({ ...g, side: null }, 'magnus')).toBe('black');
		expect(sideOf({ ...g, side: 'black' }, 'Hikaru')).toBe('black');
	});
});
