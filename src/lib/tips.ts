import { attacks, between } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, Role } from 'chessops/types';
import { parseUci } from 'chessops/util';
import { FLAGGED, judge, whiteWin, type PositionEval } from './review';
import { resultFor, type Cause } from './targets';

/*
 * Why a move went wrong, by rule of thumb: short tips on flagged moves (a piece left hanging, a
 * fork or pin the engine wanted, time trouble, a winning position let go), and which phase of the
 * game each move was in.
 */

export type Phase = 'opening' | 'middlegame' | 'endgame';

export type TipKind = 'hung' | 'fork' | 'pin' | 'time' | 'conversion';

export interface Tip {
	kind: TipKind;
	label: string;
	/** What happened, e.g. "Nxh4 wins a queen." */
	detail: string;
}

export interface MoveTips {
	phase: Phase;
	/** Only on flagged moves (an inaccuracy or worse). */
	tips: Tip[];
}

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const NAME: Record<Role, string> = {
	pawn: 'pawn',
	knight: 'knight',
	bishop: 'bishop',
	rook: 'rook',
	queen: 'queen',
	king: 'king'
};
const ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

/** Opening: each side's first 10 moves. */
const OPENING_PLIES = 20;
/** Endgame: each side has at most this much non-pawn material (Q9 R5 B3 N3). */
const ENDGAME_MATERIAL = 13;
/** A hung piece costs at least this much material over the engine's next two moves. */
const HUNG_LOSS = 2;
/** Time trouble: less than this share of the starting time left. */
const TIME_SHARE = 0.1;
/** …or less than this, when the starting time isn't known. */
const TIME_FALLBACK = 30;
/** Winning: at least this much of the winning chances, for at least this many moves in a row. */
const WINNING = 80;
const WINNING_MOVES = 3;

const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');

function material(pos: Chess, color: Color, pawns = true): number {
	return ROLES.filter((r) => pawns || r !== 'pawn').reduce(
		(sum, r) => sum + pos.board.pieces(color, r).size() * VALUE[r],
		0
	);
}

/** The phase of the game a move is played in: by ply, then by the material left. */
export function phaseOf(pos: Chess, ply: number): Phase {
	if (ply <= OPENING_PLIES) return 'opening';
	const sparse = (c: Color) => material(pos, c, false) <= ENDGAME_MATERIAL;
	return sparse('white') && sparse('black') ? 'endgame' : 'middlegame';
}

const position = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

/** Plays legal UCI moves in order, stopping at the first that isn't; returns the SANs played. */
function playLine(pos: Chess, ucis: string[]): string[] {
	const sans: string[] = [];
	for (const uci of ucis) {
		const move = parseUci(uci);
		if (!move || !pos.isLegal(move)) break;
		sans.push(makeSan(pos, move));
		pos.play(move);
	}
	return sans;
}

/**
 * A piece left hanging: after the move, the engine's reply captures and the mover is down at
 * least two pawns' worth two moves on, counting from before the move.
 */
export function hungPiece(before: string, played: string, after: PositionEval): Tip | undefined {
	const pos = position(before);
	const mover = pos.turn;
	const balance = (p: Chess) => material(p, mover) - material(p, opposite(mover));
	const start = balance(pos);
	if (playLine(pos, [played]).length === 0) return undefined;
	const reply = after.pv?.[0] && parseUci(after.pv[0]);
	if (!reply || !('from' in reply) || !pos.isLegal(reply)) return undefined;
	const taken = pos.board.get(reply.to);
	if (!taken || taken.color !== mover) return undefined;
	const sans = playLine(pos, after.pv!.slice(0, 2));
	const loss = start - balance(pos);
	if (loss < HUNG_LOSS) return undefined;
	return {
		kind: 'hung',
		label: 'Hung piece',
		detail: `${sans[0]} wins your ${NAME[taken.role]}.`
	};
}

/**
 * A missed fork: the engine's move attacked two pieces worth more than the one moved, or the
 * king and a piece.
 */
export function missedFork(before: string, best: PositionEval): Tip | undefined {
	const pos = position(before);
	const move = best.pv?.[0] && parseUci(best.pv[0]);
	if (!move || !('from' in move) || !pos.isLegal(move)) return undefined;
	const san = makeSan(pos, move);
	pos.play(move);
	const piece = pos.board.get(move.to)!;
	const worth = VALUE[piece.role];
	const hit = [...attacks(piece, move.to, pos.board.occupied).intersect(pos.board[pos.turn])].map(
		(sq) => pos.board.get(sq)!.role
	);
	const king = hit.includes('king');
	const bigger = hit.filter((r) => r !== 'king' && VALUE[r] > worth);
	const pieces = hit.filter((r) => r !== 'king' && r !== 'pawn');
	if (bigger.length + (king ? 1 : 0) < 2 && !(king && pieces.length > 0)) return undefined;
	const targets = [...(king ? ['king'] : []), ...(king ? pieces : bigger).map((r) => NAME[r])];
	return {
		kind: 'fork',
		label: 'Missed fork',
		detail: `${san} attacked the ${targets.slice(0, -1).join(', ')} and ${targets.at(-1)}.`
	};
}

/** A missed pin: the engine's move pinned a piece to the opponent's king or queen. */
export function missedPin(before: string, best: PositionEval): Tip | undefined {
	const pos = position(before);
	const move = best.pv?.[0] && parseUci(best.pv[0]);
	if (!move || !('from' in move) || !pos.isLegal(move)) return undefined;
	const san = makeSan(pos, move);
	pos.play(move);
	const piece = pos.board.get(move.to)!;
	if (!['bishop', 'rook', 'queen'].includes(piece.role)) return undefined;
	const them = pos.turn;
	const straight = (a: number, b: number) => a % 8 === b % 8 || a >> 3 === b >> 3;
	for (const role of ['king', 'queen'] as const) {
		for (const target of pos.board.pieces(them, role)) {
			const line = between(move.to, target);
			if (line.isEmpty()) continue;
			const isStraight = straight(move.to, target);
			if ((piece.role === 'rook' && !isStraight) || (piece.role === 'bishop' && isStraight))
				continue;
			const inWay = line.intersect(pos.board.occupied);
			if (inWay.size() !== 1) continue;
			const pinned = pos.board.get(inWay.first()!)!;
			if (pinned.color !== them || pinned.role === 'king') continue;
			if (role === 'queen' && pinned.role === 'queen') continue;
			return {
				kind: 'pin',
				label: 'Missed pin',
				detail: `${san} pinned the ${NAME[pinned.role]} to the ${role}.`
			};
		}
	}
	return undefined;
}

/** The starting time of a live game, in seconds, from a PGN time control like `180+2`. */
function startingTime(tc: string | null): number | undefined {
	const live = tc?.match(/^(\d+)(?:\+\d+)?$/);
	return live ? Number(live[1]) : undefined;
}

const formatClock = (s: number) =>
	`${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Time trouble: the mover had less than a tenth of the starting time left after the move. */
export function timeTrouble(clock: number | null | undefined, tc: string | null): Tip | undefined {
	if (clock == null || tc?.startsWith('1/')) return undefined;
	const start = startingTime(tc);
	const limit = start ? start * TIME_SHARE : TIME_FALLBACK;
	if (clock >= limit) return undefined;
	return {
		kind: 'time',
		label: 'Time trouble',
		detail: `${formatClock(clock)} left on the clock.`
	};
}

/** The cause a tip points to, to start a review's answer to why it happened. */
export function causeOf(tips: Tip[]): Cause | undefined {
	if (tips.some((t) => t.kind === 'time')) return 'time';
	if (tips.some((t) => t.kind === 'hung')) return 'threat';
	return undefined;
}

/** Each move's phase and, for flagged moves, its tips. */
export function moveTips(
	game: {
		fens: string[];
		ucis: string[];
		clocks: (number | null)[] | null;
		timeControl: string | null;
		result: string;
	},
	evals: PositionEval[],
	bookPlies: number
): MoveTips[] {
	const verdicts = judge(game.ucis, evals, bookPlies);
	// Failed conversions: where a side's run of 3+ winning moves ended, in a game it didn't win.
	const dropped = new Set<number>();
	for (const side of ['white', 'black'] as const) {
		if (resultFor(game.result, side) === 'won') continue;
		let run = 0;
		game.ucis.forEach((_, i) => {
			if ((i % 2 === 0) !== (side === 'white')) return;
			const w = evals[i + 1] && whiteWin(evals[i + 1]);
			if (w === undefined) return;
			const mine = side === 'white' ? w : 100 - w;
			if (mine >= WINNING) run++;
			else {
				if (run >= WINNING_MOVES) dropped.add(i);
				run = 0;
			}
		});
	}
	return game.ucis.map((uci, i) => {
		const phase = phaseOf(position(game.fens[i]), i + 1);
		const v = verdicts[i];
		if (!v || !FLAGGED.includes(v.class)) return { phase, tips: [] };
		const tips = [
			evals[i + 1] && hungPiece(game.fens[i], uci, evals[i + 1]),
			evals[i] && missedFork(game.fens[i], evals[i]),
			evals[i] && missedPin(game.fens[i], evals[i]),
			timeTrouble(game.clocks?.[i], game.timeControl),
			dropped.has(i)
				? {
						kind: 'conversion' as const,
						label: 'Failed conversion',
						detail: `Winning (${WINNING}%+) for ${WINNING_MOVES}+ moves, let go here.`
					}
				: undefined
		].filter((t): t is Tip => Boolean(t));
		return { phase, tips };
	});
}
