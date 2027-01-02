import type { Chess } from 'chessops/chess';
import { ROLES } from 'chessops/types';
import { opposite, squareFile } from 'chessops/util';
import { RANDOM } from './polyglot-random';

/*
 * The key a position has in Polyglot opening books: one random number for each thing that's true of
 * it, xored together. http://hgm.nubati.net/book_format.html
 */

const random = RANDOM.trim()
	.split(/\s+/)
	.map((hex) => BigInt(`0x${hex}`));

/** In this order from number 768 on: White's castling on the h- and a-side, then Black's. */
const ROOKS = [7, 0, 63, 56];
const CASTLING = 768;
const EN_PASSANT = 772;
const WHITE_TO_MOVE = 780;

/** The position's Polyglot key, as the signed 64-bit integer SQLite can hold. */
export function polyglotKey(pos: Chess): bigint {
	let key = 0n;
	for (const [square, { role, color }] of pos.board) {
		// Black pawn, white pawn, black knight, and so on.
		const kind = 2 * ROLES.indexOf(role) + (color === 'white' ? 1 : 0);
		key ^= random[64 * kind + square];
	}
	ROOKS.forEach((rook, i) => {
		if (pos.castles.castlingRights.has(rook)) key ^= random[CASTLING + i];
	});
	// Only if a pawn stands ready to capture, even if it's pinned.
	if (pos.epSquare !== undefined) {
		const ep = pos.epSquare;
		const pushed = ep + (pos.turn === 'white' ? -8 : 8);
		const file = squareFile(ep);
		const pawns = pos.board.pieces(pos.turn, 'pawn');
		const ready = (file > 0 && pawns.has(pushed - 1)) || (file < 7 && pawns.has(pushed + 1));
		if (ready && pos.board.pieces(opposite(pos.turn), 'pawn').has(pushed))
			key ^= random[EN_PASSANT + file];
	}
	if (pos.turn === 'white') key ^= random[WHITE_TO_MOVE];
	return BigInt.asIntN(64, key);
}
