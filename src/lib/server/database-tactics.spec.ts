import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { inShort, tacticsOver } from './database-tactics';
import { openDb, type Db } from './db/open';
import { analysis, database } from './db/schema';
import { storeGames } from './games';

const LEVEL: PositionEval[] = Array.from({ length: 6 }, () => ({ score: { cp: 20 }, pv: [] }));
const MATE: PositionEval = { score: { mate: 1 }, pv: ['h5f7'] };

/** Games in which Black walks into a mate that White plays, or misses. */
function add(db: Db, white: string, black: string, count: number, day: string, missed = false) {
	const pgns = Array.from(
		{ length: count },
		(_, i) =>
			`[White "${white}"]\n[Black "${black}${i}"]\n[Result "1-0"]\n[UTCDate "${day}"]\n\n` +
			`1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. ${missed ? 'a3' : 'Qxf7#'} 1-0`
	).map((pgn) =>
		black === 'Fan' ? pgn.replace(/Fan\d+/, 'Fan').replace('"W', `"W${count}`) : pgn
	);
	const { added } = storeGames(db, 'd', parseGames(pgns.join('\n\n')).games, 'chesscom');
	for (const gameId of added) {
		const evals = [
			...LEVEL,
			MATE,
			missed ? { score: { cp: 0 }, pv: [] } : { end: 'white' as const }
		];
		db.insert(analysis)
			.values({ gameId, engineId: 'sf', engineName: 'SF', depth: 1, status: 'done', evals })
			.run();
	}
	return added;
}

function setup() {
	const db = openDb(':memory:');
	db.insert(database)
		.values({
			id: 'd',
			name: 'Fan',
			source: 'chesscom',
			username: 'fan',
			timeClasses: ['blitz'],
			since: '2024-01'
		})
		.run();
	return db;
}

describe('tacticsOver', () => {
	it('asks for more games when there are few', () => {
		const db = setup();
		add(db, 'Fan', 'A', 9, '2024.02.10');
		expect(tacticsOver(db, 'd', 'fan')).toEqual({ games: 9, enough: false });
	});

	it('counts what the player found and missed, and what was played against them', () => {
		const db = setup();
		add(db, 'Fan', 'A', 9, '2024.02.10');
		add(db, 'Fan', 'B', 3, '2024.02.11', true);
		add(db, 'W', 'Fan', 1, '2024.02.12');
		const stats = tacticsOver(db, 'd', 'fan');
		expect(stats).toMatchObject({
			games: 13,
			found: 75,
			allowed: 1 / 13,
			motifs: [{ kind: 'mate', found: 9, missed: 3, spared: 0, allowed: 1 }],
			losses: { all: 1, decided: 1 }
		});
		if (!stats.enough) throw new Error('enough games');
		expect(stats.perGame).toHaveLength(13);
		expect(stats.perGame.at(-1)).toEqual({ found: 0, missed: 0, allowed: 1 });
		expect(stats.positions.map((p) => p.outcome)).toEqual([
			'allowed',
			'missed',
			'missed',
			'missed'
		]);
		expect(stats.positions[0]).toMatchObject({ ply: 6, side: 'black', played: ['g8f6', 'Nf6'] });
		expect(stats.positions[1]).toMatchObject({ ply: 6, side: 'white', played: ['a2a3', 'a3'] });
		expect(inShort(stats)).not.toHaveProperty('positions');
	});

	it('compares a range with the time before it, if that has enough games', () => {
		const db = setup();
		add(db, 'Fan', 'A', 10, '2024.02.10');
		const over = () => {
			const stats = tacticsOver(db, 'd', 'fan', 'week', undefined, new Date('2024-02-14T12:00Z'));
			return stats.enough && stats.before;
		};
		add(db, 'Fan', 'B', 9, '2024.02.03', true);
		expect(over()).toBeUndefined();
		add(db, 'Fan', 'C', 1, '2024.02.04');
		expect(over()).toEqual({ found: 10, allowed: 0 });
	});
});
