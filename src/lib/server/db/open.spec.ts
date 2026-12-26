import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from './open';
import { analysis, database, databaseGame, deck, game, review, reviewTarget } from './schema';

describe('openDb', () => {
	it('applies migrations to a fresh database', () => {
		const db = openDb(':memory:');
		db.insert(deck).values({ name: 'Black vs 1.e4', color: 'black' }).run();
		expect(db.select().from(deck).all()).toHaveLength(1);
	});
});

/** A new database file with only the migrations before `tag`, and its path. */
function openBefore(tag: string) {
	const dir = mkdtempSync(join(tmpdir(), 'blunderproof-migrate-'));
	const before = join(dir, 'drizzle');
	cpSync('drizzle', before, { recursive: true });
	const journal = JSON.parse(readFileSync(join(before, 'meta/_journal.json'), 'utf8')) as {
		entries: { tag: string }[];
	};
	journal.entries = journal.entries.filter((e) => e.tag < tag);
	writeFileSync(join(before, 'meta/_journal.json'), JSON.stringify(journal));
	const file = join(dir, 'db.sqlite');
	return { file, client: openDb(file, before).$client };
}

describe('migrating players to databases', () => {
	it('keeps each player’s games and their analyses, and drops games in no database', () => {
		// The migrations up to players and analyses, before databases.
		const { file, client } = openBefore('0008');
		client.exec(`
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

describe('migrating archived reviews', () => {
	it('keeps the ones with notes or a cause as finished, and drops the rest', () => {
		const { file, client } = openBefore('0017');
		client.exec(`
			INSERT INTO game (id, source, key, white, black, result, moves, pgn, created_at)
				VALUES ('g', 'pgn', 'k', 'A', 'B', '*', '["e4"]', '', 1);
			INSERT INTO review (id, game_id, engine_id, side, status, notes, found, added_at, reviewed_at)
				VALUES ('noted', 'g', 'sf', 'white', 'archived', '{"1":"Hm."}', NULL, 5000, NULL),
				       ('caused', 'g', 'sf', 'white', 'archived', '{}', 1, 6000, NULL),
				       ('untouched', 'g', 'sf', 'white', 'archived', '{}', NULL, 7000, NULL),
				       ('waiting', 'g', 'sf', 'white', 'inbox', '{}', NULL, 8000, NULL),
				       ('done', 'g', 'sf', 'white', 'reviewed', '{}', 1, 9000, 9500);
			INSERT INTO review_target (review_id, ply, kind, class, loss, cause)
				VALUES ('caused', 1, 'mistake', 'blunder', 50, 'threat'),
				       ('untouched', 1, 'mistake', 'blunder', 50, NULL),
				       ('done', 1, 'mistake', 'blunder', 50, NULL);
		`);

		const db = openDb(file);
		const kept = db
			.select({ id: review.id, status: review.status, reviewedAt: review.reviewedAt })
			.from(review)
			.orderBy(review.addedAt)
			.all();
		expect(kept).toEqual([
			{ id: 'noted', status: 'reviewed', reviewedAt: new Date(5000) },
			{ id: 'caused', status: 'reviewed', reviewedAt: new Date(6000) },
			{ id: 'waiting', status: 'inbox', reviewedAt: null },
			{ id: 'done', status: 'reviewed', reviewedAt: new Date(9500) }
		]);
		// A dropped review's moments go with it.
		expect(db.select({ id: reviewTarget.reviewId }).from(reviewTarget).all()).toEqual([
			{ id: 'caused' },
			{ id: 'done' }
		]);
	});
});
