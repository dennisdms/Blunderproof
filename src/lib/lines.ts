import type { Color } from 'chessops/types';
import { nodeAt, positionAt, positionKey, type MoveNode, type Path, type Tree } from './tree';

/*
 * Playing a deck's lines from a position. On your turn the line follows the main move (your
 * alternatives aren't drilled); on the opponent's turn every reply is its own branch.
 */

/** Whether it's `color`'s move after the moves on `path`. */
export const yourTurn = (path: Path, color: Color) =>
	(path.length % 2 === 0) === (color === 'white');

/** Keys of the positions you answer while playing the lines below `from`. */
export function lineKeys(tree: Tree, color: Color, from: Path): Set<string> {
	const keys = new Set<string>();
	const visit = (node: Tree | MoveNode, path: Path) => {
		if (node.children.length === 0) return;
		if (yourTurn(path, color)) {
			keys.add(positionKey(positionAt(tree, path).pos));
			visit(node.children[0], [...path, 0]);
		} else node.children.forEach((child, i) => visit(child, [...path, i]));
	};
	visit(nodeAt(tree, from), from);
	return keys;
}

/**
 * Every line below `from`, as the path of its last move, in the order they're played (depth
 * first, replies in tree order). With `relevant`, only branches that reach one of those position
 * keys are played, and a line stops after the last such position.
 */
export function planLines(
	tree: Tree,
	color: Color,
	from: Path,
	relevant?: ReadonlySet<string>
): Path[] {
	// Whether playing on from `path` still reaches a relevant position.
	const reaches = (node: Tree | MoveNode, path: Path): boolean => {
		if (!relevant) return node.children.length > 0;
		if (node.children.length === 0) return false;
		if (yourTurn(path, color)) {
			return (
				relevant.has(positionKey(positionAt(tree, path).pos)) ||
				reaches(node.children[0], [...path, 0])
			);
		}
		return node.children.some((child, i) => reaches(child, [...path, i]));
	};

	const lines: Path[] = [];
	const visit = (node: Tree | MoveNode, path: Path) => {
		if (!reaches(node, path)) {
			if (path.length > from.length) lines.push(path);
			return;
		}
		if (yourTurn(path, color)) visit(node.children[0], [...path, 0]);
		else {
			node.children.forEach((child, i) => {
				if (reaches(child, [...path, i]) || !relevant) visit(child, [...path, i]);
			});
		}
	};
	visit(nodeAt(tree, from), from);
	return lines;
}

/** Where each line picks up: the branch it leaves the previous line at, or `from` for the first. */
export function lineStarts(lines: Path[], from: Path): Path[] {
	return lines.map((line, i) => (i === 0 ? from : commonPrefix(lines[i - 1], line)));
}

export function commonPrefix(a: Path, b: Path): Path {
	let n = 0;
	while (n < a.length && n < b.length && a[n] === b[n]) n++;
	return a.slice(0, n);
}

/**
 * The positions passed on the way from one to another: back to where their lines part, then on to
 * the other, both ends left out. With more than `most`, an even spread of them.
 */
export function between(from: Path, to: Path, most = Infinity): Path[] {
	const shared = commonPrefix(from, to).length;
	const paths: Path[] = [];
	for (let n = from.length - 1; n >= shared; n--) paths.push(from.slice(0, n));
	for (let n = shared + 1; n <= to.length; n++) paths.push(to.slice(0, n));
	paths.pop(); // `to` itself
	if (paths.length <= most) return paths;
	const step = (paths.length + 1) / (most + 1);
	return Array.from({ length: most }, (_, i) => paths[Math.round((i + 1) * step) - 1]);
}

/** The last point on `path` (at or after `from`) where the opponent has more than one reply, else `from`. */
export function branchBefore(tree: Tree, color: Color, path: Path, from: Path): Path {
	for (let n = path.length - 1; n > from.length; n--) {
		const prefix = path.slice(0, n);
		if (!yourTurn(prefix, color) && nodeAt(tree, prefix).children.length > 1) return prefix;
	}
	return from;
}
