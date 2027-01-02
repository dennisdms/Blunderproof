import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { normalizeMove, type Chess } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { polyglotKey } from './polyglot';

/*
 * The moves played in tournament games, from https://github.com/dennisdms/chess-openings-db
 * (CC BY-SA 4.0). `scripts/fetch-openings.ts` downloads it.
 */

/** The moves played in a position, most played first, with the percentage of games each was in. */
export type Played = (pos: Chess) => { san: string; share: number }[];

export function openPlayed(path: string): Played {
	const db = new Database(path, { readonly: true, fileMustExist: true });
	const query = db.prepare<[bigint], { move: string; games: number }>(
		`select move, white + draws + black as games from moves where position = ?
		order by games desc, move`
	);
	return (pos) => {
		const rows = query.all(polyglotKey(pos));
		const total = rows.reduce((sum, r) => sum + r.games, 0);
		return rows.flatMap(({ move: uci, games }) => {
			const parsed = parseUci(uci);
			// The file has castling as the king going two squares.
			const move = parsed && normalizeMove(pos, parsed);
			return move && pos.isLegal(move)
				? [{ san: makeSan(pos, move), share: (100 * games) / total }]
				: [];
		});
	};
}

let opened: { path: string; played: Played } | undefined;

/** The moves played, or undefined while the file isn't there. */
export function playedFrom(path: string): Played | undefined {
	if (opened?.path !== path)
		opened = existsSync(path) ? { path, played: openPlayed(path) } : undefined;
	return opened?.played;
}
