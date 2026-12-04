import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { deleteNode, findLine, merge, pgnFromTree, sansAt, treeFromPgn } from '../tree';
import { deckStats } from './cards';
import type { Db } from './db/open';
import type { Deck } from './db/schema';
import {
	createDeck,
	deleteDeck,
	getDeck,
	listDecks,
	renameDeck,
	saveTree,
	setNewPerDay
} from './decks';

/*
 * MCP tools for managing decks from an AI client. Practicing stays in the web app.
 */

const ok = (value: unknown): CallToolResult => ({
	content: [{ type: 'text', text: JSON.stringify(value, null, 2) }]
});

const fail = (message: string): CallToolResult => ({
	content: [{ type: 'text', text: message }],
	isError: true
});

const deckId = z.string().describe('Deck id, from list_decks');
const pgn = z
	.string()
	.describe('PGN: one or more games from the standard start, with variations and comments');

export function mcpServer(db: Db): McpServer {
	const server = new McpServer({ name: 'blunderproof', version: '0.0.1' });

	/** Runs `fn` on the deck, or reports that it doesn't exist. */
	const withDeck = (id: string, fn: (deck: Deck) => CallToolResult) => {
		const deck = getDeck(db, id);
		return deck ? fn(deck) : fail(`No deck with id ${id}`);
	};

	server.registerTool(
		'list_decks',
		{
			description:
				'Lists repertoire decks with practice counts: due (seen cards due now), unseen, newToday (new cards still available today) and learned (seen, not yet due).',
			annotations: { readOnlyHint: true }
		},
		() => ok(listDecks(db))
	);

	server.registerTool(
		'get_deck',
		{
			description: "Gets a deck's settings, practice counts, and all its lines as one PGN game.",
			inputSchema: { id: deckId },
			annotations: { readOnlyHint: true }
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
			annotations: { idempotentHint: true }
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
			annotations: { idempotentHint: true }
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
			annotations: { destructiveHint: true }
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
				moves: z
					.string()
					.describe('The line as PGN movetext from the start, e.g. "1. e4 c5 2. Nf3"')
			},
			annotations: { destructiveHint: true }
		},
		({ id, moves }) =>
			withDeck(id, (d) => {
				let path;
				try {
					path = findLine(d.tree, moves);
				} catch (e) {
					return fail((e as Error).message);
				}
				saveTree(db, d.id, deleteNode(d.tree, path));
				return ok({ removed: sansAt(d.tree, path).join(' '), stats: deckStats(db, d) });
			})
	);

	return server;
}
