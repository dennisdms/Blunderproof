import { parseSan } from 'chessops/san';
import { expect, it } from 'vitest';
import { DeckKeeper, type SaveResult, type SaveStatus, type TreeEdit } from './deck-keeper';
import {
	addMove,
	deleteNode,
	findLine,
	pgnFromTree,
	positionAt,
	setComment,
	treeFromPgn
} from './tree';
import type { Tree } from './tree';

const tree = (pgn: string) => treeFromPgn(pgn).tree;
const pgn = (t: Tree) => pgnFromTree(t).trim();
const play =
	(san: string): TreeEdit =>
	(t, path) =>
		addMove(t, path, parseSan(positionAt(t, path).pos, san)!).tree;

/** A keeper whose saves are answered by hand, oldest first. */
function setup(start: string) {
	const sent: { pgn: string; version: number }[] = [];
	const answers: ((r: SaveResult | undefined) => void)[] = [];
	const changes: { pgn: string; dropped: boolean }[] = [];
	const statuses: SaveStatus[] = [];
	const keeper = new DeckKeeper({
		tree: tree(start),
		version: 1,
		send: (t, version) => {
			sent.push({ pgn: pgn(t), version });
			return new Promise((resolve) => answers.push(resolve));
		},
		onchange: (t, dropped) => changes.push({ pgn: pgn(t), dropped }),
		onstatus: (s) => statuses.push(s)
	});
	const answer = async (r: SaveResult | undefined) => {
		answers.shift()!(r);
		await new Promise((done) => setTimeout(done));
	};
	return { keeper, sent, changes, statuses, answer };
}

it('saves one at a time, each from the version before', async () => {
	const t = setup('1. e4 *');
	const one = t.keeper.edit([0], play('e5'));
	t.keeper.edit(findLine(one, '1. e4 e5'), play('Nf3'));
	expect(t.sent).toEqual([{ pgn: '1. e4 e5 *', version: 1 }]);
	await t.answer({ version: 2 });
	expect(t.sent[1]).toEqual({ pgn: '1. e4 e5 2. Nf3 *', version: 2 });
	await t.answer({ version: 3 });
	expect(t.statuses).toEqual(['saving', 'saved']);
	expect(t.changes).toEqual([]);
});

it('makes an edit again on a deck that changed elsewhere', async () => {
	const t = setup('1. e4 e5 *');
	t.keeper.edit([0, 0], (tr, path) => setComment(tr, path, 'Mine'));
	// 1.d4 came first meanwhile, so the line isn't where it was.
	await t.answer({ newer: { tree: tree('1. d4 (1. e4 e5) d5 *'), version: 5 } });
	expect(t.changes).toHaveLength(1);
	expect(t.sent[1]).toEqual({ pgn: '1. d4 ( 1. e4 e5 { Mine } ) 1... d5 *', version: 5 });
	await t.answer({ version: 6 });
	expect(t.statuses.at(-1)).toBe('saved');
});

it('drops an edit whose line is gone', async () => {
	const t = setup('1. e4 e5 *');
	t.keeper.edit([0, 0], deleteNode);
	await t.answer({ newer: { tree: tree('1. d4 *'), version: 5 } });
	expect(t.changes).toEqual([{ pgn: '1. d4 *', dropped: true }]);
	expect(t.sent).toHaveLength(1);
});

it('keeps a failed edit for the next save, and only loads a newer deck without any', async () => {
	const t = setup('1. e4 *');
	t.keeper.edit([0], play('e5'));
	await t.answer(undefined);
	expect(t.statuses.at(-1)).toBe('error');
	expect(t.keeper.load(tree('1. d4 *'), 9)).toBe(false);
	t.keeper.edit([0], play('c5'));
	expect(t.sent[1]).toEqual({ pgn: '1. e4 e5 ( 1... c5 ) *', version: 1 });
	await t.answer({ version: 2 });
	expect(t.keeper.load(tree('1. e4 *'), 1)).toBe(false);
	expect(t.keeper.load(tree('1. d4 *'), 3)).toBe(true);
	expect(t.changes.at(-1)?.pgn).toBe('1. d4 *');
});
