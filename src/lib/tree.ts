import { Chess } from 'chessops/chess';
import { makeBoardFen, makeFen } from 'chessops/fen';
import {
	ChildNode,
	defaultGame,
	emptyHeaders,
	makeComment,
	makePgn,
	parseComment,
	parsePgn,
	startingPosition,
	type Node as PgnNode,
	type PgnNodeData
} from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import type { Color, Move } from 'chessops/types';
import { fromComment, isShape, toComment, type Shape } from './shapes';

/** A move in a deck's tree. `children[0]` is the main line; the rest are variations. */
export interface MoveNode {
	san: string;
	comment?: string;
	/** Arrows and highlighted squares shown with the comment, on the position after the move. */
	shapes?: Shape[];
	children: MoveNode[];
}

/** A deck's move tree, rooted at the initial position. */
export interface Tree {
	children: MoveNode[];
}

/** Child indices from the root to a node; `[]` is the initial position. */
export type Path = number[];

export const emptyTree = (): Tree => ({ children: [] });

export function nodeAt(tree: Tree, path: Path): Tree | MoveNode {
	let node: Tree | MoveNode = tree;
	for (const i of path) {
		const child: MoveNode | undefined = node.children[i];
		if (!child) throw new Error(`No node at path ${path.join(',')}`);
		node = child;
	}
	return node;
}

/** Replays the moves along `path`, returning the resulting position and the last move played. */
export function positionAt(tree: Tree, path: Path): { pos: Chess; lastMove?: Move } {
	const pos = Chess.default();
	let lastMove: Move | undefined;
	let node: Tree | MoveNode = tree;
	for (const i of path) {
		const child: MoveNode = node.children[i];
		lastMove = parseSan(pos, child.san);
		if (!lastMove) throw new Error(`Illegal move ${child.san}`);
		pos.play(lastMove);
		node = child;
	}
	return { pos, lastMove };
}

/** Pieces on the board after the main line's first `plies` moves, as FEN: a deck's picture. */
export function openingFen(tree: Tree, plies = 8): string {
	const path: Path = [];
	for (let n: Tree | MoveNode = tree; n.children.length && path.length < plies; n = n.children[0]) {
		path.push(0);
	}
	return makeBoardFen(positionAt(tree, path).pos.board);
}

/** Position key shared by transpositions: the FEN without move counters. */
export const positionKey = (pos: Chess): string => makeFen(pos.toSetup(), { epd: true });

/** The SANs along `path`, e.g. for showing the line that led to a position. */
export function sansAt(tree: Tree, path: Path): string[] {
	const sans: string[] = [];
	let node: Tree | MoveNode = tree;
	for (const i of path) {
		const child: MoveNode = node.children[i];
		sans.push(child.san);
		node = child;
	}
	return sans;
}

/** The path of a line given by its SANs, if the tree has it. */
export function pathOf(tree: Tree, sans: string[]): Path | undefined {
	const path = pathAlong(tree, sans);
	return path.length === sans.length ? path : undefined;
}

/** The path as far along a line as the tree goes. */
export function pathAlong(tree: Tree, sans: string[]): Path {
	const path: Path = [];
	let node: Tree | MoveNode = tree;
	for (const san of sans) {
		const i: number = node.children.findIndex((c) => c.san === san);
		if (i === -1) break;
		path.push(i);
		node = node.children[i];
	}
	return path;
}

const clone = (tree: Tree): Tree => structuredClone(tree);

/** Adds `move` after `path`, reusing an existing child with the same move. Returns the new tree and the move's path. */
export function addMove(tree: Tree, path: Path, move: Move): { tree: Tree; path: Path } {
	const { pos } = positionAt(tree, path);
	if (!pos.isLegal(move)) throw new Error('Illegal move');
	const san = makeSan(pos, move);
	const next = clone(tree);
	const parent = nodeAt(next, path);
	let i = parent.children.findIndex((c) => c.san === san);
	if (i === -1) i = parent.children.push({ san, children: [] }) - 1;
	return { tree: next, path: [...path, i] };
}

/** Removes the node at `path` and everything after it. */
export function deleteNode(tree: Tree, path: Path): Tree {
	if (path.length === 0) return emptyTree();
	const next = clone(tree);
	nodeAt(next, path.slice(0, -1)).children.splice(path[path.length - 1], 1);
	return next;
}

/** Makes the node at `path` the main line among its siblings. Returns the new tree and the node's new path. */
export function promote(tree: Tree, path: Path): { tree: Tree; path: Path } {
	if (path.length === 0) return { tree, path };
	const next = clone(tree);
	const siblings = nodeAt(next, path.slice(0, -1)).children;
	const [node] = siblings.splice(path[path.length - 1], 1);
	siblings.unshift(node);
	return { tree: next, path: [...path.slice(0, -1), 0] };
}

export function setComment(tree: Tree, path: Path, comment: string): Tree {
	if (path.length === 0) return tree;
	const next = clone(tree);
	const node = nodeAt(next, path) as MoveNode;
	if (comment.trim()) node.comment = comment.trim();
	else delete node.comment;
	return next;
}

export function setShapes(tree: Tree, path: Path, shapes: Shape[]): Tree {
	if (path.length === 0) return tree;
	const next = clone(tree);
	const node = nodeAt(next, path) as MoveNode;
	if (shapes.length) node.shapes = [...shapes];
	else delete node.shapes;
	return next;
}

/** Merges `other` into `tree`: new moves are appended as variations, existing comments are kept. */
export function merge(tree: Tree, other: Tree): Tree {
	const next = clone(tree);
	const mergeChildren = (into: MoveNode[], from: MoveNode[]) => {
		for (const node of from) {
			const existing = into.find((c) => c.san === node.san);
			if (!existing) into.push(structuredClone(node));
			else {
				existing.comment ??= node.comment;
				existing.shapes ??= node.shapes;
				mergeChildren(existing.children, node.children);
			}
		}
	};
	mergeChildren(next.children, other.children);
	return next;
}

/** Positions where it's `color`'s move and the tree has an answer, one per position key. */
export function deckPositions(
	tree: Tree,
	color: Color
): { key: string; answer: string; path: Path }[] {
	const seen = new Map<string, { key: string; answer: string; path: Path }>();
	const visit = (node: Tree | MoveNode, path: Path) => {
		if (node.children.length === 0) return;
		const { pos } = positionAt(tree, path);
		const key = positionKey(pos);
		if (pos.turn === color && !seen.has(key)) {
			seen.set(key, { key, answer: node.children[0].san, path });
		}
		node.children.forEach((child, i) => visit(child, [...path, i]));
	};
	visit(tree, []);
	return [...seen.values()];
}

/** Checks every move is legal from the initial position and returns a cleaned copy. */
export function validateTree(value: unknown): Tree {
	const toNode = (raw: unknown, pos: Chess): MoveNode => {
		const r = raw as Partial<MoveNode>;
		const move = typeof r?.san === 'string' ? parseSan(pos, r.san) : undefined;
		if (!move) throw new Error(`Illegal move ${String(r?.san)}`);
		const san = makeSan(pos, move);
		const after = pos.clone();
		after.play(move);
		const node: MoveNode = { san, children: toChildren(r.children, after) };
		if (typeof r.comment === 'string' && r.comment.trim()) node.comment = r.comment.trim();
		const shapes = Array.isArray(r.shapes) ? r.shapes.filter(isShape) : [];
		if (shapes.length) node.shapes = shapes;
		return node;
	};
	const toChildren = (raw: unknown, pos: Chess): MoveNode[] =>
		Array.isArray(raw) ? raw.map((c) => toNode(c, pos)) : [];
	return { children: toChildren((value as Partial<Tree>)?.children, Chess.default()) };
}

/** Finds the line given as PGN movetext (e.g. "1. e4 e5 2. Nf3"), throwing if the tree doesn't have it. */
export function findLine(tree: Tree, movetext: string): Path {
	const [game] = parsePgn(movetext);
	const sans = game ? [...game.moves.mainline()].map((m) => m.san) : [];
	if (sans.length === 0) throw new Error('No moves given');
	const pos = Chess.default();
	const path: Path = [];
	let node: Tree | MoveNode = tree;
	for (const raw of sans) {
		const move = parseSan(pos, raw);
		if (!move) throw new Error(`Illegal move ${raw}`);
		const san = makeSan(pos, move);
		const i: number = node.children.findIndex((c) => c.san === san);
		if (i === -1)
			throw new Error(
				`The deck has no ${san} after ${sansAt(tree, path).join(' ') || 'the start'}`
			);
		pos.play(move);
		path.push(i);
		node = node.children[i];
	}
	return path;
}

/** The tree as one PGN game, with variations, comments and shapes. */
export function pgnFromTree(tree: Tree): string {
	const toPgn = (node: MoveNode): ChildNode<PgnNodeData> => {
		const child = new ChildNode<PgnNodeData>({ san: node.san });
		if (node.comment || node.shapes) {
			child.data.comments = [
				makeComment({ text: node.comment ?? '', shapes: toComment(node.shapes ?? []) })
			];
		}
		child.children = node.children.map(toPgn);
		return child;
	};
	const game = defaultGame<PgnNodeData>(emptyHeaders);
	game.moves.children = tree.children.map(toPgn);
	return makePgn(game);
}

export interface PgnImport {
	tree: Tree;
	games: number;
	errors: string[];
}

/** Parses PGN text (any number of games, with variations and comments) into one merged tree. */
export function treeFromPgn(text: string): PgnImport {
	let tree = emptyTree();
	const errors: string[] = [];
	const games = parsePgn(text);
	let imported = 0;
	games.forEach((game, g) => {
		const event = game.headers.get('Event');
		const name = `Game ${g + 1}${event && event !== '?' ? ` (${event})` : ''}`;
		const start = startingPosition(game.headers);
		if (start.isErr || makeFen(start.value.toSetup()) !== makeFen(Chess.default().toSetup())) {
			errors.push(`${name}: only games from the standard starting position are supported`);
			return;
		}
		try {
			tree = merge(tree, { children: convert(game.moves, Chess.default()) });
			imported++;
		} catch (e) {
			errors.push(`${name}: ${(e as Error).message}`);
		}
	});
	if (games.length === 0) errors.push('No games found in PGN');
	return { tree, games: imported, errors };
}

function convert(node: PgnNode<PgnNodeData>, pos: Chess): MoveNode[] {
	return node.children.map((child) => {
		const move = parseSan(pos, child.data.san);
		if (!move) throw new Error(`illegal move ${child.data.san}`);
		const san = makeSan(pos, move);
		const after = pos.clone();
		after.play(move);
		const out: MoveNode = { san, children: convert(child, after) };
		const parsed = child.data.comments?.map((c) => parseComment(c)) ?? [];
		const comment = parsed
			.map((c) => c.text)
			.join(' ')
			.trim();
		if (comment) out.comment = comment;
		const shapes = parsed.flatMap((c) => fromComment(c.shapes));
		if (shapes.length) out.shapes = shapes;
		return out;
	});
}
