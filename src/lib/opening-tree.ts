import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { Move } from 'chessops/types';
import type { GameResult } from './targets';

/*
 * The moves a player's games open with, as a tree that counts how the games through each move went,
 * and the sunburst that draws it: a ring for each move, a slice as wide as its share of the games.
 */

/** How many moves deep openings are followed, White's and Black's each counting. */
export const OPENING_PLIES = 10;
/** A move in fewer games than this share isn't kept: its slice would be too thin to see. */
const THINNEST = 1 / 720;

export interface OpeningTree extends Record<GameResult, number> {
	games: number;
	/** The moves played from here, the one played most first. */
	children: OpeningMove[];
}

export interface OpeningMove extends OpeningTree {
	san: string;
	/** The opening it reaches, when that's another than before it. */
	name?: string;
}

const emptyTree = (): OpeningTree => ({ games: 0, won: 0, drawn: 0, lost: 0, children: [] });

/** Gathers games' first moves. A line is followed until one game is left in it. */
export function openingTree(
	games: { sans: string[]; result: GameResult }[],
	nameOf: (pos: Chess) => string | undefined = () => undefined
): OpeningTree {
	const fewest = games.length * THINNEST;
	const fill = (
		node: OpeningTree,
		through: typeof games,
		ply: number,
		pos: Chess,
		name: string | undefined
	) => {
		node.games = through.length;
		for (const g of through) node[g.result]++;
		if (ply === OPENING_PLIES || (ply > 0 && through.length === 1)) return;
		const next = Map.groupBy(
			through.filter((g) => g.sans.length > ply),
			(g) => g.sans[ply]
		);
		for (const [san, went] of next) {
			const move = went.length >= fewest ? parseSan(pos, san) : undefined;
			if (!move) continue;
			const after = pos.clone();
			after.play(move);
			const reached = nameOf(after) ?? name;
			const child: OpeningMove = { san, ...emptyTree() };
			if (reached !== name) child.name = reached;
			fill(child, went, ply + 1, after, reached);
			node.children.push(child);
		}
		node.children.sort((a, b) => b.games - a.games || a.san.localeCompare(b.san));
	};
	const root = emptyTree();
	fill(root, games, 0, Chess.default(), undefined);
	return root;
}

export interface OpeningLine {
	/** The moves followed: all of those asked for, or as far as the tree goes. */
	sans: string[];
	node: OpeningTree;
	name?: string;
	pos: Chess;
	lastMove?: Move;
}

/** Follows moves down the tree, as far as it has them. */
export function followLine(tree: OpeningTree, sans: string[]): OpeningLine {
	const line: OpeningLine = { sans: [], node: tree, pos: Chess.default() };
	for (const san of sans) {
		const child = line.node.children.find((c) => c.san === san);
		const move = child && parseSan(line.pos, san);
		if (!move) break;
		line.pos.play(move);
		line.lastMove = move;
		line.node = child;
		line.name = child.name ?? line.name;
		line.sans.push(san);
	}
	return line;
}

/** A move numbered as in a game score, e.g. "2. Nf3", or "2… Nc6" for Black's. */
export const numbered = (san: string, ply: number) =>
	`${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${san}`;

/** The slices' colors, one for each first move. */
export type Hue = 'blue' | 'gold' | 'cyan' | 'grey' | 'violet';

const FIRST: Record<string, Hue> = { e4: 'blue', d4: 'gold', c4: 'cyan', Nf3: 'grey' };
const REPLIES: Record<string, Hue> = {
	e5: 'blue',
	d5: 'blue',
	c5: 'gold',
	Nf6: 'gold',
	e6: 'cyan',
	c6: 'grey'
};
/** A first move in more games than this is as good as the only one: replies get the colors. */
const ONLY = 0.8;

export interface Slice {
	/** The moves to it, joined by spaces. */
	id: string;
	sans: string[];
	node: OpeningMove;
	hue: Hue;
	d: string;
	/** Where its name goes, if it fits. */
	label?: { x: number; y: number };
}

/** The circle's radius in its own units, and that of the hole in its middle. */
export const RADIUS = 300;
export const HOLE = 88;

/** Each ring's outer edge; the first moves get the most room. */
const EDGES = (() => {
	const widths = Array.from({ length: OPENING_PLIES }, (_, i) => 32 - i * 1.6);
	const scale = (RADIUS - HOLE) / widths.reduce((a, b) => a + b);
	const edges = [HOLE];
	for (const w of widths) edges.push(edges.at(-1)! + w * scale);
	return edges;
})();

const at = (r: number, turn: number) => {
	const a = turn * 2 * Math.PI;
	return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};

/** A ring's part between two turns of the circle, each from 0 to 1. */
function ringPart(inner: number, outer: number, from: number, to: number): string {
	// An arc can't end where it starts, so a whole ring is two halves.
	if (to - from > 0.9999) {
		const half = from + 0.5;
		return `${ringPart(inner, outer, from, half)}${ringPart(inner, outer, half, to)}`;
	}
	const large = to - from > 0.5 ? 1 : 0;
	return (
		`M${at(outer, from)}A${outer} ${outer} 0 ${large} 1 ${at(outer, to)}` +
		`L${at(inner, to)}A${inner} ${inner} 0 ${large} 0 ${at(inner, from)}Z`
	);
}

/** The tree's slices. What games a line doesn't follow any further leave a gap. */
export function sunburst(tree: OpeningTree): Slice[] {
	const slices: Slice[] = [];
	const visit = (node: OpeningTree, before: string[], start: number, hue?: Hue) => {
		let from = start;
		for (const child of node.children) {
			const sans = [...before, child.san];
			const to = from + child.games / tree.games;
			const [inner, outer] = [EDGES[before.length], EDGES[before.length + 1]];
			const only = before.length === 0 && child.games > ONLY * tree.games;
			const own = hue ?? (before.length === 0 ? FIRST : REPLIES)[child.san] ?? 'violet';
			const middle = (inner + outer) / 2;
			const turn = ((from + to) / 2) * 2 * Math.PI;
			// Names stay upright, so how much of a ring they take depends on where they are in it.
			const [w, h] = [child.san.length * 6.5, 11];
			const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
			const fits =
				w * sin + h * cos < outer - inner && w * cos + h * sin < (to - from) * 2 * Math.PI * middle;
			slices.push({
				id: sans.join(' '),
				sans,
				node: child,
				hue: own,
				d: ringPart(inner, outer, from, to),
				label: fits ? { x: middle * Math.sin(turn), y: -middle * Math.cos(turn) } : undefined
			});
			visit(child, sans, from, only ? undefined : own);
			from = to;
		}
	};
	visit(tree, [], 0);
	return slices;
}
