import { describe, expect, it } from 'vitest';
import { replay } from './games';
import { hungByMove, hungInGame } from './hung';
import type { PositionEval } from './review';

const cp = (n: number, ...pv: string[]): PositionEval => ({ score: { cp: n }, pv });
const fenAfter = (sans: string) => replay(sans.split(' ')).fens.at(-1)!;

describe('hungByMove', () => {
	it('finds a piece moved to where it can be taken', () => {
		const fen = fenAfter('e4 e5 Nf3');
		expect(hungByMove(fen, 'd8h4', cp(0), cp(900, 'f3h4'))).toEqual({
			role: 'queen',
			square: 'h4',
			capture: 'Nxh4',
			fresh: true
		});
	});

	it('tells a piece already hanging from one just hung', () => {
		// The knight on d5 was attacked by the c-pawn; a3 leaves it there.
		const fen = fenAfter('e4 e5 Nf3 d6 Ng5 Qxg5 Nc3 Qg6 Nd5 c6');
		expect(hungByMove(fen, 'a2a3', cp(-300), cp(-650, 'c6d5'))).toMatchObject({
			role: 'knight',
			square: 'd5',
			fresh: false
		});
	});

	it('finds one in a game long decided', () => {
		const fen = fenAfter('e4 e5 Nf3');
		expect(hungByMove(fen, 'd8h4', cp(-2000), cp(-1100, 'f3h4'))).toBeDefined();
	});

	it('leaves out even trades, sacrifices and pieces the engine wouldn’t take', () => {
		const spanish = fenAfter('e4 e5 Nf3 Nc6 Bb5 a6');
		// Even if it was a poor trade.
		expect(hungByMove(spanish, 'b5c6', cp(150), cp(0, 'd7c6'))).toBeUndefined();
		// It can be taken, but the engine is fine with that.
		const fen = fenAfter('e4 e5 Nf3');
		expect(hungByMove(fen, 'd8h4', cp(0), cp(50, 'f3h4'))).toBeUndefined();
		expect(hungByMove(fen, 'd8h4', cp(0), cp(900, 'd2d4'))).toBeUndefined();
		// Mated either way.
		const mate = (n: number): PositionEval => ({ score: { mate: n }, pv: ['f3h4'] });
		expect(hungByMove(fen, 'd8h4', mate(5), mate(3))).toBeUndefined();
		expect(hungByMove(fen, 'd8h4', undefined, cp(900, 'f3h4'))).toBeUndefined();
	});
});

describe('hungInGame', () => {
	const evals = [cp(30), cp(30), cp(30), cp(0), cp(900, 'f3h4'), cp(900)];
	const outcome = (sans: string, side: 'white' | 'black' = 'black') =>
		hungInGame(replay(sans.split(' ')), evals, side).map((h) => [h.ply, h.outcome]);

	it('says whether it was taken, for your own pieces', () => {
		expect(outcome('e4 e5 Nf3 Qh4 Nxh4')).toEqual([[4, 'taken']]);
		expect(outcome('e4 e5 Nf3 Qh4 d4')).toEqual([[4, 'missed']]);
		expect(outcome('e4 e5 Nf3 Qh4')).toEqual([[4, 'over']]);
		expect(outcome('e4 e5 Nf3 Qh4 Nxh4', 'white')).toEqual([]);
	});
});
