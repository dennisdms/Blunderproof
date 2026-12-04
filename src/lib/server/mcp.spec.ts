import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { practiceQueue } from './cards';
import { openDb } from './db/open';
import { getDeck } from './decks';
import { mcpServer } from './mcp';

async function setup() {
	const db = openDb(':memory:');
	const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
	await mcpServer(db).connect(serverSide);
	const client = new Client({ name: 'test', version: '0' });
	await client.connect(clientSide);
	/** Calls a tool and parses its JSON result; tool errors come back as `{ error }`. */
	const call = async <T = Record<string, string>>(
		name: string,
		args: Record<string, unknown> = {}
	): Promise<T> => {
		const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
		const text = result.content[0].type === 'text' ? result.content[0].text : '';
		return (result.isError ? { error: text } : JSON.parse(text)) as T;
	};
	return { db, call };
}

describe('mcp', () => {
	it('creates, lists, renames and deletes decks', async () => {
		const { call } = await setup();
		const { id } = await call('create_deck', {
			name: 'Italian',
			color: 'white',
			pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 *'
		});
		await call('rename_deck', { id, name: 'Giuoco' });
		await call('set_new_per_day', { id, newPerDay: 5 });
		expect(await call('list_decks')).toMatchObject([
			{ id, name: 'Giuoco', unseen: 3, newToday: 3 }
		]);
		expect(await call('get_deck', { id })).toMatchObject({
			newPerDay: 5,
			pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 *\n'
		});
		await call('delete_deck', { id });
		expect(await call('list_decks')).toEqual([]);
	});

	it('adds and removes lines, keeping cards in sync', async () => {
		const { db, call } = await setup();
		const { id } = await call('create_deck', {
			name: 'Sicilian',
			color: 'black',
			pgn: '1. e4 c5 *'
		});
		const added = await call('add_lines', { id, pgn: '1. e4 c5 2. Nf3 d6 *\n\n1. d4 d5 *' });
		expect(added).toMatchObject({ games: 2, errors: [], stats: { unseen: 3 } });
		expect(practiceQueue(db, getDeck(db, id)!)).toHaveLength(3);

		expect(await call('remove_line', { id, moves: '1. e4 c5 2. Nf3' })).toMatchObject({
			removed: 'e4 c5 Nf3',
			stats: { unseen: 2 }
		});
		expect((await call('get_deck', { id })).pgn).toBe('1. e4 ( 1. d4 d5 ) 1... c5 *\n');
	});

	it('reports bad input as tool errors', async () => {
		const { call } = await setup();
		expect(await call('get_deck', { id: 'nope' })).toEqual({ error: 'No deck with id nope' });
		const { id } = await call('create_deck', { name: 'Empty', color: 'white' });
		expect((await call('add_lines', { id, pgn: '1. e4 e5 2. Ke3 *' })).error).toMatch(
			/illegal move Ke3/
		);
		expect((await call('remove_line', { id, moves: '1. d4' })).error).toBe(
			'The deck has no d4 after the start'
		);
	});
});
