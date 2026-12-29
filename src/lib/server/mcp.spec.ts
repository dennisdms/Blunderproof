import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import { practiceQueue } from './cards';
import { openDb } from './db/open';
import { analysis, database } from './db/schema';
import { getDeck } from './decks';
import { storeGames } from './games';
import { mcpServer } from './mcp';
import { ready, requestReview, reviewsToPrepare } from './reviews';
import { getSetting } from './settings';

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
	return { db, call, client };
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

	it('comments, draws on and promotes lines', async () => {
		const { call } = await setup();
		const { id } = await call('create_deck', {
			name: 'Openings',
			color: 'white',
			pgn: '1. e4 e5 2. Nf3 (2. Nc3) *'
		});
		const moves = '1. e4 e5 2. Nc3';
		await call('set_comment', { id, moves, comment: 'Vienna' });
		await call('set_shapes', { id, moves, shapes: ['Gc3d5'] });
		expect(await call('promote_line', { id, moves })).toEqual({ changed: moves });
		expect((await call('get_deck', { id })).pgn).toBe(
			'1. e4 e5 2. Nc3 { Vienna [%cal Gc3d5] } ( 2. Nf3 ) *\n'
		);
		await call('set_comment', { id, moves, comment: '' });
		expect((await call('get_deck', { id })).pgn).not.toContain('Vienna');
		expect((await call('set_shapes', { id, moves, shapes: ['e4'] })).error).toMatch(/Not a shape/);
	});

	it('practices a deck', async () => {
		const { call } = await setup();
		const { id: deck } = await call('create_deck', {
			name: 'Sicilian',
			color: 'black',
			pgn: '1. e4 c5 { Open } *'
		});
		type Practice = { waiting: number; cards: { key: string }[] };
		const { waiting, cards } = await call<Practice>('get_practice_cards', { deck });
		expect(waiting).toBe(1);
		expect(cards[0]).toMatchObject({ line: '1. e4', answer: 'c5', comment: 'Open', new: true });
		expect(await call('grade_card', { deck, key: cards[0].key, grade: 'easy' })).toMatchObject({
			stats: { unseen: 0, learned: 1 }
		});
		expect(await call('get_practice_cards', { deck })).toMatchObject({ waiting: 0, cards: [] });
		expect((await call('grade_card', { deck, key: 'nope', grade: 'good' })).error).toBeDefined();
	});

	/** A database of the fan's: a loss with Black by hanging the queen, reviewed, and a win. */
	async function withGames() {
		const t = await setup();
		const d = t.db
			.insert(database)
			.values({
				name: 'Fan',
				source: 'chesscom',
				username: 'fan',
				timeClasses: [],
				since: '2024-01'
			})
			.returning()
			.get();
		const pgn = (white: string, black: string, result: string, day: string, moves: string) =>
			`[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n[TimeControl "180"]\n[UTCDate "2024.02.${day}"]\n\n${moves} ${result}`;
		const { games } = parseGames(
			[
				pgn('Opp', 'Fan', '1-0', '12', '1. e4 e5 2. Nf3 Qh4 3. Nxh4'),
				pgn('Fan', 'Other', '1-0', '13', '1. d4 d5')
			].join('\n\n')
		);
		const [lost] = storeGames(t.db, d.id, games, 'chesscom').added;
		const cp = (n: number, ...pv: string[]) => ({ score: { cp: n }, pv });
		const evals = [
			cp(30, 'e2e4'),
			cp(30, 'e7e5'),
			cp(30, 'g1f3'),
			cp(0, 'b8c6'),
			cp(900, 'f3h4'),
			cp(900, 'b8c6')
		];
		t.db
			.insert(analysis)
			.values({ gameId: lost, engineId: 'sf', engineName: 'SF', depth: 18, status: 'done', evals })
			.run();
		requestReview(t.db, {
			gameId: lost,
			databaseId: d.id,
			engineId: 'sf',
			side: 'black',
			manual: true
		});
		const [r] = reviewsToPrepare(t.db);
		ready(
			t.db,
			r.id,
			r.targets.map((m) => ({ ...m, lines: null }))
		);
		return { ...t, databaseId: d.id, lost, review: r.id };
	}

	it('finds and reads games', async () => {
		const { call, databaseId, lost } = await withGames();
		const found = async (filter: object) =>
			(
				await call<{ games: { white: string }[] }>('list_games', {
					database: databaseId,
					...filter
				})
			).games.map((g) => g.white);
		expect(await found({})).toEqual(['Fan', 'Opp']);
		expect(await found({ result: 'lost' })).toEqual(['Opp']);
		expect(await found({ result: 'won' })).toEqual(['Fan']);
		expect(await found({ opponent: 'oth' })).toEqual(['Fan']);
		expect(await found({ opponent: 'fan' })).toEqual([]);
		expect(await found({ to: '2024-02-12' })).toEqual(['Opp']);
		expect(await found({ from: '2024-02-13' })).toEqual(['Fan']);
		expect(await found({ speed: 'rapid' })).toEqual([]);

		const game = await call<{ moves: unknown[] }>('get_game', { id: lost });
		expect(game).toMatchObject({ playerSide: 'black', outcome: 'lost' });
		expect(game.moves[3]).toMatchObject({
			ply: 4,
			move: '2... Qh4',
			eval: '+9.00',
			class: 'blunder',
			better: 'Nc6'
		});
		expect(await call('get_database_stats', { id: databaseId })).toMatchObject({
			results: { all: { won: 1, lost: 1, drawn: 0 } }
		});
	});

	it('reviews a game', async () => {
		const { call, review: id } = await withGames();
		expect(await call('list_inbox')).toMatchObject([{ kind: 'game', game: { id } }]);
		await call('write_note', { id, ply: 4, text: 'Loses the queen.' });
		await call('write_note', { id, ply: 0, kind: 'own', text: 'Too fast.' });
		expect((await call('write_note', { id, ply: 9, text: 'x' })).error).toMatch(/only 5 plies/);

		type Review = { moments: { id: number }[] };
		const review = await call<Review>('get_review', { id });
		expect(review).toMatchObject({
			notes: [
				{ move: 'the whole game', kind: 'own', text: 'Too fast.' },
				{ move: '2... Qh4', kind: 'engine', text: 'Loses the queen.' }
			],
			moments: [{ move: '2... Qh4', kind: 'mistake', cause: null }]
		});
		const moment = review.moments[0].id;
		expect(await call('record_moment', { id, moment, found: 'solved', cause: 'rushed' })).toEqual({
			left: 0,
			finished: true
		});
		expect(await call('list_reviews', { text: 'queen' })).toMatchObject({ total: 1 });
		expect((await call('pass_review', { id })).error).toBeDefined();

		const again = await call('review_again', { id });
		expect(await call('cancel_review', { id: again.id })).toMatchObject({ finishedReview: id });
		await call('delete_review', { id });
		expect((await call('get_review', { id })).error).toBe(`No review with id ${id}`);
	});

	it('changes settings, but not whether MCP is on', async () => {
		const { db, call, client } = await setup();
		expect(await call('update_settings', { analysisDepth: 20, mcp: true })).toEqual({
			analysisDepth: 20,
			analysisEngine: null,
			boardCoordinates: true
		});
		expect(getSetting(db, 'mcp')).toBe(false);
		expect((await call('update_settings', { analysisDepth: 50 })).error).toBeDefined();
		const { tools } = await client.listTools();
		expect(tools.map((t) => t.name).filter((n) => /mcp|app|token|connect/.test(n))).toEqual([]);
	});
});
