import type { CommentShape } from 'chessops/pgn';
import { makeSquare, parseSquare } from 'chessops/util';

/*
 * Arrows and highlighted squares on a move, stored as PGN `%cal`/`%csl` tokens:
 * "Ge2e4" is a green arrow from e2 to e4, "Rd4" a red circle on d4.
 */

export type Shape = string;
export type ShapeColor = 'green' | 'red' | 'yellow' | 'blue';

const letters: Record<ShapeColor, string> = { green: 'G', red: 'R', yellow: 'Y', blue: 'B' };
const colors: Record<string, ShapeColor> = { G: 'green', R: 'red', Y: 'yellow', B: 'blue' };

export const isShape = (value: unknown): value is Shape =>
	typeof value === 'string' && /^[GRYB][a-h][1-8]([a-h][1-8])?$/.test(value);

export interface ParsedShape {
	color: ShapeColor;
	orig: string;
	dest?: string;
}

export function parseShape(shape: Shape): ParsedShape {
	return {
		color: colors[shape[0]],
		orig: shape.slice(1, 3),
		dest: shape.length > 3 ? shape.slice(3, 5) : undefined
	};
}

export function makeShape({ color, orig, dest }: ParsedShape): Shape {
	return `${letters[color]}${orig}${dest && dest !== orig ? dest : ''}`;
}

export const fromComment = (shapes: CommentShape[]): Shape[] =>
	shapes.map((s) =>
		makeShape({ color: s.color, orig: makeSquare(s.from), dest: makeSquare(s.to) })
	);

export const toComment = (shapes: Shape[]): CommentShape[] =>
	shapes.map(parseShape).map(({ color, orig, dest }) => ({
		color,
		from: parseSquare(orig)!,
		to: parseSquare(dest ?? orig)!
	}));
