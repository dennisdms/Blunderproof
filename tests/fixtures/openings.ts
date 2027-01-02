import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { engineUci } from '../../src/lib/uci';
import { polyglotKey } from '../../src/lib/server/openings/polyglot';

/** After these moves, the moves played and in how many games. */
const PLAYED: [line: string, moves: Record<string, number>][] = [
	['', { e4: 600, d4: 395, Nf3: 5 }],
	['e4', { c5: 300, e5: 200, c6: 100 }],
	['e4 c6 d4 d5 e5 Bf5 Nf3 e6', { c3: 10, Be2: 90 }],
	['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6', { 'O-O': 80, d3: 20 }]
];

/** A small stand-in for the chess-openings-db file. Returns its path, for OPENINGS_DB. */
export function makeOpenings(): string {
	const path = join(mkdtempSync(join(tmpdir(), 'blunderproof-openings-')), 'openings.sqlite');
	const db = new Database(path);
	db.exec(`create table moves (position integer, move text, white integer, draws integer,
		black integer, primary key (position, move)) without rowid`);
	const insert = db.prepare('insert into moves values (?, ?, ?, 0, 0)');
	for (const [line, moves] of PLAYED) {
		const pos = Chess.default();
		for (const san of line.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
		for (const [san, games] of Object.entries(moves)) {
			insert.run(polyglotKey(pos), engineUci(pos, parseSan(pos, san)!), games);
		}
	}
	db.close();
	return path;
}
