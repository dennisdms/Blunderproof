import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { opposite, parseUci } from 'chessops/util';
import { hangingPieces, motifsOfMove, VALUE, type Motif, type MotifKind } from './motifs';
import { MIN_GAIN } from './motifs/board';
import { verdict, type PositionEval } from './review';

/*
 * Which tactic an engine's line is. A motif counts only if the line cashes it in: a strong move
 * that happens to fork two pieces isn't a fork unless that's how it wins. Pins aren't told apart:
 * against Lichess's labelled puzzles, only about half of those found were right.
 */

/** The kinds, as shown: the plural for how many, the singular for one of them. */
export const KINDS: Record<TacticKind, { label: string; one: string }> = {
	hanging: { label: 'Hanging pieces', one: 'Hanging piece' },
	fork: { label: 'Forks', one: 'Fork' },
	skewer: { label: 'Skewers', one: 'Skewer' },
	discovery: { label: 'Discovered attacks', one: 'Discovered attack' },
	mate: { label: 'Checkmates', one: 'Checkmate' },
	other: { label: 'Other tactics', one: 'Tactic' }
};

export type TacticKind = 'mate' | Exclude<MotifKind, 'pin'> | 'other';

/** How many of the side's own moves of the line are looked at. */
const DEPTH = 4;
/** How many more of its moves it may take to cash a motif in. */
const PAYOFF = 2;
/** The motifs a move makes, the most telling first. */
const MADE = ['fork', 'skewer', 'discovery'] as const;

/** What a side has on the board over the other, in pawns. */
function balance(pos: Chess, side: Color): number {
	const worth = (color: Color) =>
		(Object.keys(VALUE) as Role[]).reduce(
			(sum, role) => sum + pos.board.pieces(color, role).size() * VALUE[role],
			0
		);
	return worth(side) - worth(opposite(side));
}

/** Whether the line, from just after the move that made it, cashes a motif in. */
function pays(motif: Motif, made: number, moves: NormalMove[], after: Chess[], start: number) {
	const { by, kind, targets } = motif;
	let from: Square | undefined = motif.from;
	// Where the targets stand, until they move or are taken.
	const standing = new Set<Square>(targets);
	for (let i = made + 1; i < moves.length && i <= made + 2 * PAYOFF; i++) {
		const move = moves[i];
		if ((i - made) % 2 === 1) {
			if (move.to === from) from = undefined;
			standing.delete(move.from);
			continue;
		}
		const takes = after[i - 1].board[opposite(by)].has(move.to);
		const hit = takes && standing.has(move.to);
		const won =
			hit && move.from === from
				? // A skewer wins the one behind.
					kind !== 'skewer' || move.to === targets[1]
				: // After a discovered check, whatever the line then takes.
					kind === 'discovery' && takes && after[made].board.king.has(targets[0]);
		// Once it's been taken back, if it can be.
		if (won && balance(after[Math.min(i + 1, after.length - 1)], by) - start >= MIN_GAIN)
			return true;
		if (move.from === from) from = move.to;
		standing.delete(move.to);
	}
	return false;
}

/**
 * The tactic in a line from a position, for the side to move: what its first move does, before what
 * comes up later in it; undefined if the line wins nothing. `before` is the opponent's move that led
 * here and the position it was played in, so that only taking back doesn't count as winning.
 */
export function tacticOf(
	pos: Chess,
	line: NormalMove[],
	before?: { pos: Chess; move: NormalMove }
): TacticKind | undefined {
	const by = pos.turn;
	const moves: NormalMove[] = [];
	const after: Chess[] = [];
	let now = pos;
	// Past this, a line is often guesswork, and a mate isn't a tactic any more.
	for (const move of line.slice(0, 2 * (DEPTH + PAYOFF))) {
		if (!now.isLegal(move)) break;
		now = now.clone();
		now.play(move);
		moves.push(move);
		after.push(now);
	}
	if (moves.length === 0) return undefined;
	if (now.isCheckmate() && now.turn !== by) return 'mate';

	const start = balance(before?.pos ?? pos, by);
	const wins = (p: Chess) => balance(p, by) - start >= MIN_GAIN;
	if (!after.some(wins)) return undefined;
	const madeBy = (i: number) =>
		MADE.find((kind) =>
			motifsOfMove(i === 0 ? pos : after[i - 1], moves[i], [kind]).some((m) =>
				pays(m, i, moves, after, start)
			)
		);

	const first = madeBy(0);
	if (first) return first;
	const [{ to }] = moves;
	const taken = before && before.move.to === to && before.pos.board.get(to);
	const hung = hangingPieces(pos, opposite(by)).find((p) => p.square === to);
	if (hung && wins(after[1] ?? now) && hung.loss - (taken ? VALUE[taken.role] : 0) >= MIN_GAIN)
		return 'hanging';
	for (let i = 2; i < moves.length && i < 2 * DEPTH; i += 2) {
		const later = madeBy(i);
		if (later) return later;
	}
	// Where the line has settled: its end is often guesswork.
	return wins(after[2 * DEPTH - 1] ?? now) ? 'other' : undefined;
}

/** A move that gives away this much of the winning chances gives the other side a chance. */
const MISTAKE = 10;
/** A reply that gives away less than this is about as good as the tactic. */
const AS_GOOD = 5;

/** A move, as UCI and as SAN. */
export type Played = [uci: string, san: string];

export interface GameTactic {
	kind: TacticKind;
	/** Whose tactic it was. */
	by: Color;
	/** They played it, or something about as good. */
	taken: boolean;
	/** The ply of the position it was there in. */
	ply: number;
	fen: string;
	/** The mistake that allowed it, what was played instead or in answer, and the tactic. */
	mistake: Played;
	reply: Played;
	tactic: Played;
	/** The winning chances the mistake gave away, and those the reply did, of 100. */
	allowed: number;
	missed: number;
}

export interface GameTactics {
	tactics: GameTactic[];
	/** Whether each side's costliest move allowed a tactic that was played, or missed one. */
	decided: Record<Color, boolean>;
}

const normal = (uci: string | undefined) => {
	const move = uci ? parseUci(uci) : undefined;
	return move && 'from' in move ? move : undefined;
};

/**
 * The tactics in a game, by an engine's evals: after a mistake, when the best reply is one. One
 * still there a move later, or only then cashed in, counts once.
 */
export function tacticsInGame(
	{ fens, ucis }: { fens: string[]; ucis: string[] },
	evals: PositionEval[]
): GameTactics {
	const mover = (i: number): Color => (i % 2 === 0 ? 'white' : 'black');
	const losses = ucis.map(
		(uci, i) => verdict(mover(i), evals[i], evals[i + 1], evals[i]?.pv?.[0] === uci)?.loss ?? 0
	);
	const position = (i: number) => Chess.fromSetup(parseFen(fens[i]).unwrap()).unwrap();

	const all: (GameTactic & { pv: string[] })[] = [];
	// Without an answer, as when the game is resigned, it was neither played nor missed.
	for (let i = 0; i < ucis.length - 1; i++) {
		const pv = evals[i + 1]?.pv;
		const move = normal(ucis[i]);
		const reply = normal(ucis[i + 1]);
		if (losses[i] < MISTAKE || !pv?.length || !move || !reply) continue;
		const before = position(i);
		const pos = position(i + 1);
		const line = pv.flatMap((uci) => normal(uci) ?? []);
		const kind = tacticOf(pos, line, { pos: before, move });
		if (!kind) continue;
		all.push({
			kind,
			by: pos.turn,
			taken: pv[0] === ucis[i + 1] || losses[i + 1] < AS_GOOD,
			ply: i + 1,
			fen: fens[i + 1],
			mistake: [ucis[i], makeSan(before, move)],
			reply: [ucis[i + 1], makeSan(pos, reply)],
			tactic: [pv[0], makeSan(pos, line[0])],
			allowed: losses[i],
			missed: losses[i + 1],
			pv
		});
	}

	const decided = (side: Color) => {
		const own = losses.map((loss, i) => (mover(i) === side ? loss : -1));
		const worst = own.indexOf(Math.max(...own));
		return all.some((t) =>
			t.by === side ? !t.taken && t.ply === worst : t.taken && t.ply === worst + 1
		);
	};

	const tactics: GameTactic[] = [];
	for (const [n, { pv, ...tactic }] of all.entries()) {
		const last = all.findLast((t, m) => m < n && t.by === tactic.by && t.ply === tactic.ply - 2);
		if (last?.taken) {
			// What they played goes on to win what it was after.
			const to = last.reply[0].slice(2, 4);
			if (last.pv.slice(2, 5).includes(pv[0]) || pv[0].startsWith(to)) continue;
		} else if (last && last.pv[0].slice(2, 4) === pv[0].slice(2, 4)) {
			// Still there: how it ends is what counts.
			const at = tactics.findIndex((t) => t.ply === last.ply);
			if (at >= 0) tactics.splice(at, 1);
		}
		tactics.push(tactic);
	}
	return { tactics, decided: { white: decided('white'), black: decided('black') } };
}
