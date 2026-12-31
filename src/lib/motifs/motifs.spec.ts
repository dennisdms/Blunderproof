import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSquare, parseUci } from 'chessops/util';
import type { Color, NormalMove } from 'chessops/types';
import { describe, expect, it } from 'vitest';
import { replay } from '../games';
import {
	findMotifs,
	hangingPieces,
	MOTIF_KINDS,
	motifsOfMove,
	type Motif,
	type MotifKind
} from '.';

const position = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
/** E.g. `c7 > e8 a8`, with a `?` if the piece isn't safe. */
const show = (m: Motif) =>
	`${makeSquare(m.from)}${m.safe ? '' : '?'} > ${m.targets.map(makeSquare).join(' ')}`;
/** White's motifs of a kind. */
const find = (kind: MotifKind, fen: string) =>
	findMotifs({ pos: position(fen), by: 'white' }, [kind]).map(show);
const play = (fen: string, uci: string, kinds?: MotifKind[]) =>
	motifsOfMove(position(fen), parseUci(uci) as NormalMove, kinds);

/** A position with its colors swapped, seen from the other side. */
function mirrored(fen: string): string {
	const [board, turn] = fen.split(' ');
	const swapped = board.replace(/[a-z]/gi, (c) => (c < 'a' ? c.toLowerCase() : c.toUpperCase()));
	return `${swapped.split('/').reverse().join('/')} ${turn === 'w' ? 'b' : 'w'} - - 0 1`;
}

/** What it's about, the position, and White's motifs in it. */
type Case = [string, string, string[]];

describe('hangingPieces', () => {
	const black = (fen: string) =>
		hangingPieces(position(fen), 'black').map((p) => `${p.role} ${makeSquare(p.square)} ${p.loss}`);

	it.each<Case>([
		['an undefended knight', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['knight d5 3']],
		['whoever’s turn it is', '4k3/8/8/3n4/8/8/8/3RK3 b - - 0 1', ['knight d5 3']],
		['not a defended knight', '4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', []],
		['a defended queen a rook attacks', '4k3/8/4p3/3q4/8/8/8/3RK3 w - - 0 1', ['queen d5 4']],
		['one attacked twice, defended once', '3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', ['knight d5 3']],
		['one whose defender is pinned', '4k3/4p3/3n4/8/8/8/4R3/3RK3 w - - 0 1', ['knight d6 3']],
		['not one whose attacker is pinned', '3rk3/8/8/8/2n5/3B4/8/3K4 w - - 0 1', []],
		['not a defended one only a king attacks', '4k3/8/8/8/8/2b5/3n4/4K3 w - - 0 1', []],
		['not a pawn', '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1', []],
		// Black gets out of check first, and the pawn still defends the knight.
		['not a defended one during a check', '4k3/8/2p5/3n4/8/8/8/3RRK2 b - - 0 1', []]
	])('finds %s', (_, fen, found) => expect(black(fen)).toEqual(found));
});

describe('hanging', () => {
	it.each<Case>([
		['the attacker that wins it', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['d1 > d5']],
		['the cheaper of two', '4k3/8/4p3/3r4/4P3/8/8/3RK3 w - - 0 1', ['e4 > d5']],
		['nothing at the start', makeFen(Chess.default().toSetup()), []]
	])('finds %s', (_, fen, found) => expect(find('hanging', fen)).toEqual(found));
});

describe('fork', () => {
	it.each<Case>([
		['king and rook', 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', ['c7 > e8 a8']],
		['a pawn’s', '4k3/8/8/2r1n3/3P4/8/8/4K3 b - - 0 1', ['d4 > c5 e5']],
		['a king’s', '6k1/8/8/2n1b3/3K4/8/8/8 w - - 0 1', ['d4 > c5 e5']],
		['three at once', 'r3k3/2N5/4q3/8/8/8/8/6K1 b - - 0 1', ['c7 > e8 e6 a8']],
		['one that can be taken', 'r2k4/2N5/8/8/8/8/8/4K3 b - - 0 1', []],
		['not a defended piece worth no more', '4k3/3p4/2n5/8/Q7/8/8/4K3 b - - 0 1', []],
		['not pawns', '4k3/8/8/2p1p3/8/3N4/8/4K3 b - - 0 1', []],
		['not a pinned piece’s', '4r1k1/8/2r3r1/4N3/8/8/8/4K3 w - - 0 1', []]
	])('finds %s', (_, fen, found) => expect(find('fork', fen)).toEqual(found));
});

describe('pin', () => {
	it.each<Case>([
		['to the king', '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', ['b5 > c6 e8']],
		['to the queen', '3qk3/8/5n2/6B1/8/8/8/4K3 b - - 0 1', ['g5 > f6 d8']],
		['to a rook', '6kr/8/5n2/8/3B4/8/8/4K3 b - - 0 1', ['d4 > f6 h8']],
		['not a pawn to a rook', '6kr/8/5p2/8/3B4/8/8/4K3 b - - 0 1', []],
		['the king’s first', '1q5k/8/3n1p2/8/3B1B2/8/8/4K3 b - - 0 1', ['d4 > f6 h8', 'f4 > d6 b8']],
		['not to a defended rook', '3rk3/8/8/3n4/8/8/8/3RK3 b - - 0 1', []],
		['not with two in the way', '4k3/3p4/2n5/1B6/8/8/8/4K3 b - - 0 1', []],
		['not with one of your own in the way', '4k3/3P4/2n5/1B6/8/8/8/4K3 b - - 0 1', []],
		['one by a piece that can be taken', '4k3/8/p1n5/1B6/8/8/8/4K3 b - - 0 1', ['b5? > c6 e8']],
		['one that can take back', '4k3/4r3/8/8/8/8/4R3/6K1 b - - 0 1', ['e2? > e7 e8']]
	])('finds %s', (_, fen, found) => expect(find('pin', fen)).toEqual(found));
});

describe('skewer', () => {
	it.each<Case>([
		['king, then queen', '4q3/8/8/4k3/8/8/8/K3R3 b - - 0 1', ['e1 > e5 e8']],
		['queen, then rook', '6r1/8/8/3q4/8/1B6/8/K6k b - - 0 1', ['b3? > d5 g8']],
		['two rooks', '6r1/8/8/3r4/8/1B6/8/K6k b - - 0 1', ['b3 > d5 g8']],
		['not a pin', '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', []],
		// The king can step to where it defends the knight.
		['not a piece the king still defends', '4n3/4k3/8/8/8/8/8/K3R3 b - - 0 1', []],
		['not a defended piece', 'r3n3/8/8/4k3/8/8/8/1K2R3 b - - 0 1', []],
		['not a front piece that can stay', '4k2b/8/3p4/4n3/8/8/1B6/4K3 b - - 0 1', []]
	])('finds %s', (_, fen, found) => expect(find('skewer', fen)).toEqual(found));
});

describe('discovery', () => {
	const discoveries = (fen: string, uci: string) => play(fen, uci, ['discovery']).map(show);

	it.each<[string, string, string, string[]]>([
		['a check', '4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4c5', ['e1 > e8']],
		['an attack on a queen', '3q2k1/8/8/8/3B4/8/8/K2R4 w - - 0 1', 'd4e5', ['d1? > d8']],
		['not a piece that moves up its line', '4k3/8/8/8/8/4P3/8/K3R3 w - - 0 1', 'e3e4', []],
		['not a defended piece', '3rk3/8/8/8/3B4/8/8/K2R4 w - - 0 1', 'd4e5', []],
		['not a castled rook', '6k1/8/8/8/8/8/8/1n2K2R w K - 0 1', 'e1h1', []]
	])('finds %s', (_, fen, uci, found) => expect(discoveries(fen, uci)).toEqual(found));

	it('needs the move', () => {
		expect(find('discovery', '4k3/8/8/2N5/8/8/8/K3R3 b - - 0 1')).toEqual([]);
	});
});

describe('findMotifs', () => {
	it('finds every kind, for either side', () => {
		const pos = position('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1');
		expect(findMotifs({ pos, by: 'white' }).map((m) => m.kind)).toEqual(['hanging', 'fork']);
		expect(findMotifs({ pos, by: 'black' })).toEqual([]);
	});

	it('leaves the position as it was', () => {
		const pos = position('4q3/8/2n5/1B2k3/8/8/8/K3R3 b - - 0 1');
		const fen = makeFen(pos.toSetup());
		for (const kind of MOTIF_KINDS) findMotifs({ pos, by: 'white' }, [kind]);
		motifsOfMove(pos, parseUci('e5d6') as NormalMove);
		expect(makeFen(pos.toSetup())).toBe(fen);
	});

	it('finds the same for both sides, all through a game', () => {
		const opera =
			'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#';
		const all = (fen: string, by: Color, flip: number) =>
			findMotifs({ pos: position(fen), by })
				.map((m) =>
					JSON.stringify([m.kind, m.from ^ flip, m.targets.map((t) => t ^ flip).sort(), m.safe])
				)
				.sort();
		const found = replay(opera.split(' ')).fens.map((fen) => {
			const motifs = all(fen, 'white', 0);
			// Pawns trade ranks and pieces trade colors: square ^ 56 is the same one from the other side.
			expect(all(mirrored(fen), 'black', 56)).toEqual(motifs);
			return motifs.length;
		});
		expect(Math.max(...found)).toBeGreaterThan(0);
	});

	it('works for Black', () => {
		const pos = position('4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1');
		expect(findMotifs({ pos, by: 'black' }, ['fork']).map(show)).toEqual(['c2 > e1 a1']);
	});
});

describe('motifsOfMove', () => {
	it('finds what the move makes', () => {
		const made = play('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7');
		expect(made.map((m) => m.kind)).toEqual(['hanging', 'fork']);
	});

	it('leaves out what was there already', () => {
		// The bishop steps back along its pin, or something else moves.
		const fen = '4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1';
		expect(play(fen, 'b5a4', ['pin'])).toEqual([]);
		expect(play(fen, 'e1e2', ['pin'])).toEqual([]);
	});
});
