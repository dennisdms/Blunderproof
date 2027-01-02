import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import type { NormalMove } from 'chessops/types';
import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { replay } from './games';
import type { PositionEval } from './review';
import { tacticOf, tacticsInGame } from './tactics';

const position = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const moves = (ucis: string) => ucis.split(' ').map((u) => parseUci(u) as NormalMove);
const tactic = (fen: string, line: string) => tacticOf(position(fen), moves(line));

const FORK = 'r3k2r/ppp2ppp/8/8/1n6/8/PPP1BPPP/R3K2R b KQkq - 1 1';

describe('tacticOf', () => {
	it.each([
		['mate', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8'],
		['fork', FORK, 'b4c2 e1d1 c2a1'],
		['skewer', '3r2k1/5ppp/8/8/4K3/8/5PPP/4Q3 b - - 1 1', 'd8e8 e4d3 e8e1'],
		['discovery', 'rnbqkb1r/pppp1ppp/5n2/4N3/8/8/PPPPQPPP/RNB1KB1R w KQkq - 2 5', 'e5c6 d8e7 c6e7'],
		[
			'hanging',
			'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 1 4',
			'a6b5 f3e5 c6e5'
		]
	])('tells a %s', (kind, fen, line) => {
		expect(tactic(fen, line)).toBe(kind);
	});

	it('only counts a motif the line cashes in', () => {
		expect(tactic(FORK, 'b4c2 e1d1 e8c8')).toBeUndefined();
	});

	it('finds one that comes up later in the line', () => {
		const fen = '6k1/ppr5/6p1/5pN1/b7/7P/3R2P1/7K w - - 2 38';
		// The rook checks first, then the knight forks king and rook.
		expect(tactic(fen, 'd2d8 g8g7 g5e6 g7f6 e6c7')).toBe('fork');
		expect(tactic(fen, 'd2d8 g8g7 g5e6')).toBeUndefined();
	});

	it('leaves out taking back', () => {
		const pos = position('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4');
		const [take, back] = moves('b5c6 d7c6');
		const after = pos.clone();
		after.play(take);
		expect(tacticOf(after, [back], { pos, move: take })).toBeUndefined();
	});

	it('has nothing for an empty or illegal line', () => {
		expect(tacticOf(position(FORK), [])).toBeUndefined();
		expect(tactic(FORK, 'a1a8')).toBeUndefined();
	});

	it('calls what wins some other way just that', () => {
		// The pawn queens.
		expect(tactic('8/P7/8/8/8/2k5/8/K7 w - - 0 1', 'a7a8q c3b3')).toBe('other');
	});
});

describe('tacticsInGame', () => {
	const cp = (n: number, ...pv: string[]): PositionEval => ({ score: { cp: n }, pv });
	/** The game's tactics, as `<ply> <whose> <kind> <taken>`. */
	const show = (game: { fens: string[]; ucis: string[] }, evals: PositionEval[]) =>
		tacticsInGame(game, evals).tactics.map(
			(t) => `${t.ply} ${t.by} ${t.kind} ${t.taken ? 'taken' : 'missed'}`
		);
	const scholar = 'e4 e5 Bc4 Nc6 Qh5 Nf6';
	const level = Array.from({ length: 6 }, () => cp(20));
	const mate: PositionEval = { score: { mate: 1 }, pv: ['h5f7'] };

	it('finds a tactic played after a mistake, and the loss it decided', () => {
		const evals = [...level, mate, { end: 'white' } as PositionEval];
		const game = replay(`${scholar} Qxf7#`.split(' '));
		expect(show(game, evals)).toEqual(['6 white mate taken']);
		expect(tacticsInGame(game, evals).tactics[0]).toMatchObject({
			mistake: ['g8f6', 'Nf6'],
			reply: ['h5f7', 'Qxf7#'],
			tactic: ['h5f7', 'Qxf7#'],
			fen: game.fens[6]
		});
		expect(tacticsInGame(game, evals).decided).toEqual({ white: false, black: true });
	});

	it('finds one missed', () => {
		const game = replay(`${scholar} a3`.split(' '));
		const evals = [...level, mate, cp(-500)];
		expect(show(game, evals)).toEqual(['6 white mate missed']);
		expect(tacticsInGame(game, evals).decided.white).toBe(true);
	});

	it('leaves out one the game ended on, and mistakes that allow none', () => {
		expect(show(replay(scholar.split(' ')), [...level, mate])).toEqual([]);
		const quiet = [...level.slice(0, 5), cp(600, 'h5f3', 'd7d6'), cp(600)];
		expect(show(replay(scholar.split(' ')), quiet)).toEqual([]);
	});

	it('counts a piece left hanging for two moves once, as it ended', () => {
		const game = replay('e4 e5 Nf3 Qh4 Nc3 a6 Nxh4'.split(' '));
		const won = cp(900, 'f3h4', 'g8f6');
		const evals = [cp(20), cp(20), cp(20), cp(20), won, cp(0), won, cp(900)];
		expect(show(game, evals)).toEqual(['6 white hanging taken']);
	});

	it('counts a fork and what it goes on to win once', () => {
		const fens = ['r3k2r/ppp2ppp/8/8/1n6/3B4/PPP2PPP/R3K2R w KQkq - 0 1'];
		const ucis = ['d3e2', 'b4c2', 'e1d1', 'c2a1'];
		const pos = position(fens[0]);
		for (const move of moves(ucis.join(' '))) {
			pos.play(move);
			fens.push(makeFen(pos.toSetup()));
		}
		const evals = [
			cp(0),
			cp(-300, 'b4c2', 'e1d1', 'c2a1'),
			cp(-300),
			cp(-700, 'c2a1', 'd1c1'),
			cp(-700)
		];
		expect(show({ fens, ucis }, evals)).toEqual(['1 black fork taken']);
	});
});
