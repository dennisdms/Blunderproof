import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from './open';
import { analysis, database, databaseGame, deck, game } from './schema';

describe('openDb', () => {
	it('applies migrations to a fresh database', () => {
		const db = openDb(':memory:');
		db.insert(deck).values({ name: 'Black vs 1.e4', color: 'black' }).run();
		expect(db.select().from(deck).all()).toHaveLength(1);
	});
});

describe('migrating players to databases', () => {
	it('keeps each player’s games and their analyses, and drops games in no database', () => {
		const dir = mkdtempSync(join(tmpdir(), 'blunderproof-migrate-'));
		// The migrations up to players and analyses, before databases.
		const before = join(dir, 'drizzle');
		cpSync('drizzle', before, { recursive: true });
		const journal = JSON.parse(readFileSync(join(before, 'meta/_journal.json'), 'utf8')) as {
			entries: { tag: string }[];
		};
		journal.entries = journal.entries.filter((e) => e.tag < '0008');
		writeFileSync(join(before, 'meta/_journal.json'), JSON.stringify(journal));
		const file = join(dir, 'db.sqlite');
		openDb(file, before).$client.exec(`
			INSERT INTO player VALUES ('p1', 'chesscom', 'Hikaru', '["blitz"]', '2024-01', '2024-02', 1, 1);
			INSERT INTO game (id, source, key, white, black, result, moves, pgn, created_at, player_id)
				VALUES ('g1', 'chesscom', 'k1', 'Hikaru', 'X', '1-0', '["e4"]', '', 1, 'p1'),
				       ('g2', 'pgn', 'k2', 'A', 'B', '*', '["d4"]', '', 1, NULL);
			INSERT INTO analysis (game_id, engine_id, engine_name, depth, status, created_at)
				VALUES ('g1', 'sf', 'Stockfish', 18, 'done', 1);
		`);

		const db = openDb(file);
		expect(db.select().from(database).all()).toMatchObject([
			{ id: 'p1', name: 'Hikaru', source: 'chesscom', username: 'Hikaru', syncedThrough: '2024-02' }
		]);
		expect(db.select().from(databaseGame).all()).toEqual([{ databaseId: 'p1', gameId: 'g1' }]);
		expect(db.select({ id: game.id }).from(game).all()).toEqual([{ id: 'g1' }]);
		expect(db.select().from(analysis).all()).toHaveLength(1);
	});
});
