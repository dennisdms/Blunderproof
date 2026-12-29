import { z } from 'zod';
import { isShape } from '../../shapes';
import {
	deleteNode,
	findLine,
	merge,
	pgnFromTree,
	promote,
	sansAt,
	setComment,
	setShapes,
	treeFromPgn,
	type Path,
	type Tree
} from '../../tree';
import { deckStats } from '../cards';
import type { Deck } from '../db/schema';
import {
	createDeck,
	deleteDeck,
	getDeck,
	listDecks,
	renameDeck,
	saveTree,
	setNewPerDay
} from '../decks';

import { deletes, fail, movetext, ok, reads, sets, type AddTools } from './tool';

const deckId = z.string().describe('Deck id, from list_decks');
const pgn = z
	.string()
	.describe('PGN: one or more games from the standard start, with variations and comments');

const moves = z
	.string()
	.describe('The line as PGN movetext from the start, e.g. "1. e4 c5 2. Nf3"');

export const deckTools: AddTools = (server, db) => {
	/** Runs `fn` on the deck, or reports that it doesn't exist. */
	const withDeck = (id: string, fn: (deck: Deck) => ReturnType<typeof ok>) => {
		const deck = getDeck(db, id);
		return deck ? fn(deck) : fail(`No deck with id ${id}`);
	};
	/** The same with the path of one of its lines, or why it isn't there. */
	const withLine = (
		id: string,
		moves: string,
		fn: (deck: Deck, path: Path) => ReturnType<typeof ok>
	) =>
		withDeck(id, (d) => {
			let path;
			try {
				path = findLine(d.tree, moves);
			} catch (e) {
				return fail((e as Error).message);
			}
			return fn(d, path);
		});

	server.registerTool(
		'list_decks',
		{
			description:
				'Lists repertoire decks with practice counts: due (seen cards due now), unseen, newToday (new cards still available today) and learned (seen, not yet due).',
			annotations: reads
		},
		() => ok(listDecks(db))
	);

	server.registerTool(
		'get_deck',
		{
			description: "Gets a deck's settings, practice counts, and all its lines as one PGN game.",
			inputSchema: { id: deckId },
			annotations: reads
		},
		({ id }) =>
			withDeck(id, (d) =>
				ok({
					id: d.id,
					name: d.name,
					color: d.color,
					newPerDay: d.newPerDay,
					stats: deckStats(db, d),
					pgn: pgnFromTree(d.tree)
				})
			)
	);

	server.registerTool(
		'create_deck',
		{
			description:
				'Creates a deck for the side you play, optionally starting with lines from PGN. You drill the moves for `color`; every opponent reply in the lines becomes its own branch.',
			inputSchema: {
				name: z.string().trim().min(1),
				color: z.enum(['white', 'black']),
				pgn: pgn.optional()
			}
		},
		({ name, color, pgn }) => {
			if (!pgn?.trim()) return ok({ id: createDeck(db, name, color).id, games: 0, errors: [] });
			const { tree, games, errors } = treeFromPgn(pgn);
			if (games === 0) return fail(`No games could be imported:\n${errors.join('\n')}`);
			return ok({ id: createDeck(db, name, color, tree).id, games, errors });
		}
	);

	server.registerTool(
		'rename_deck',
		{
			description: 'Renames a deck.',
			inputSchema: { id: deckId, name: z.string().trim().min(1) },
			annotations: sets
		},
		({ id, name }) =>
			withDeck(id, (d) => {
				renameDeck(db, d.id, name);
				return ok({ id: d.id, name });
			})
	);

	server.registerTool(
		'set_new_per_day',
		{
			description: 'Sets how many unseen cards practice introduces per day.',
			inputSchema: { id: deckId, newPerDay: z.number().int().min(0).max(999) },
			annotations: sets
		},
		({ id, newPerDay }) =>
			withDeck(id, (d) => {
				setNewPerDay(db, d.id, newPerDay);
				return ok({ id: d.id, newPerDay });
			})
	);

	server.registerTool(
		'delete_deck',
		{
			description: 'Deletes a deck with its cards and practice history. This cannot be undone.',
			inputSchema: { id: deckId },
			annotations: deletes
		},
		({ id }) =>
			withDeck(id, (d) => {
				deleteDeck(db, d.id);
				return ok({ deleted: d.id, name: d.name });
			})
	);

	server.registerTool(
		'add_lines',
		{
			description:
				'Adds lines from PGN to a deck. New moves become variations; existing moves, comments and practice progress are kept.',
			inputSchema: { id: deckId, pgn }
		},
		({ id, pgn }) =>
			withDeck(id, (d) => {
				const { tree, games, errors } = treeFromPgn(pgn);
				if (games === 0) return fail(`No games could be imported:\n${errors.join('\n')}`);
				saveTree(db, d.id, merge(d.tree, tree));
				return ok({ games, errors, stats: deckStats(db, d) });
			})
	);

	server.registerTool(
		'remove_line',
		{
			description:
				'Removes the last move of the given line from a deck, with everything after it. Cards for positions no longer in the deck lose their progress.',
			inputSchema: {
				id: deckId,
				moves
			},
			annotations: deletes
		},
		({ id, moves }) =>
			withLine(id, moves, (d, path) => {
				saveTree(db, d.id, deleteNode(d.tree, path));
				return ok({ removed: sansAt(d.tree, path).join(' '), stats: deckStats(db, d) });
			})
	);

	/** Changes the last move of a line, and answers with the line. */
	const change = (id: string, moves: string, edit: (tree: Tree, path: Path) => Tree) =>
		withLine(id, moves, (d, path) => {
			saveTree(db, d.id, edit(d.tree, path));
			return ok({ changed: movetext(sansAt(d.tree, path)) });
		});

	server.registerTool(
		'set_comment',
		{
			description:
				'Sets the comment on the last move of a line, replacing the one there; an empty one removes it. get_deck shows the comments.',
			inputSchema: { id: deckId, moves, comment: z.string().max(10_000) },
			annotations: { ...deletes, ...sets }
		},
		({ id, moves, comment }) => change(id, moves, (t, p) => setComment(t, p, comment))
	);

	server.registerTool(
		'set_shapes',
		{
			description:
				'Sets the arrows and circles drawn on the board after the last move of a line, replacing those there; none removes them.',
			inputSchema: {
				id: deckId,
				moves,
				shapes: z
					.array(z.string().refine(isShape, 'Not a shape'))
					.describe(
						'A color (G, R, Y or B) and squares: "Ge2e4" is a green arrow from e2 to e4, "Rd4" a red circle on d4'
					)
			},
			annotations: { ...deletes, ...sets }
		},
		({ id, moves, shapes }) => change(id, moves, (t, p) => setShapes(t, p, shapes))
	);

	server.registerTool(
		'promote_line',
		{
			description:
				'Makes the last move of a line the main one in its position. For the side the deck is for, that’s the answer practice asks for.',
			inputSchema: { id: deckId, moves },
			annotations: sets
		},
		({ id, moves }) => change(id, moves, (t, p) => promote(t, p).tree)
	);
};
