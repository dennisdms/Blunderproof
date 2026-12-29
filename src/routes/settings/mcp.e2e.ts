import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { expect, test, type Page } from '@playwright/test';
import { install } from '../engines.helpers';

// One test, as the switch is the whole server's.

/** An app as the MCP SDK has them: it keeps what it's given, and says where it would send you. */
async function makeApp(name: string, url: string) {
	// Where you're sent back to, on a port that's free.
	const listener = createServer((_, res) => res.end('Back in the app'));
	await new Promise<void>((done) => listener.listen(0, 'localhost', done));
	const back = `http://localhost:${(listener.address() as AddressInfo).port}/callback`;
	const kept: { client?: object; tokens?: object; verifier?: string; visit?: URL } = {};
	const authProvider = {
		redirectUrl: back,
		clientMetadata: { client_name: name, redirect_uris: [back] },
		state: () => 'some-state',
		clientInformation: () => kept.client,
		saveClientInformation: (c: object) => void (kept.client = c),
		tokens: () => kept.tokens,
		saveTokens: (t: object) => void (kept.tokens = t),
		saveCodeVerifier: (v: string) => void (kept.verifier = v),
		codeVerifier: () => kept.verifier,
		redirectToAuthorization: (u: URL) => void (kept.visit = u)
	} as unknown as OAuthClientProvider;
	const transport = () => new StreamableHTTPClientTransport(new URL(url), { authProvider });
	const connect = async () => {
		const client = new Client({ name, version: '0' });
		await client.connect(transport());
		return client;
	};
	return { kept, back, transport, connect, close: () => listener.close() };
}

type App = Awaited<ReturnType<typeof makeApp>>;

const toggle = (page: Page) => page.getByRole('checkbox', { name: 'MCP' });

async function flip(page: Page, on: boolean) {
	if ((await toggle(page).isChecked()) === on) return;
	const saved = page.waitForResponse((r) => r.url().includes('?/mcp'));
	await toggle(page).setChecked(on);
	await saved;
}

/** Picks an answer on the Connect page, and gives the address it leads back to. */
async function answer(page: Page, app: App, button: string) {
	await page.goto(app.kept.visit!.href);
	await page.getByRole('button', { name: button }).click();
	await page.waitForURL(`${app.back}**`);
	return new URL(page.url()).searchParams;
}

/** Works through the app with the tools, as an AI would, beside pages open in the browser. */
async function useTools(page: Page, client: Client) {
	const call = async <T = Record<string, string>>(name: string, args: object = {}): Promise<T> => {
		const result = (await client.callTool({ name, arguments: { ...args } })) as CallToolResult;
		const text = result.content[0].type === 'text' ? result.content[0].text : '';
		if (result.isError) throw new Error(`${name}: ${text}`);
		return JSON.parse(text) as T;
	};
	const run = test.info().repeatEachIndex;

	// A line added while the deck is open stays when the page saves an edit of its own.
	const deck = await call('create_deck', { name: `By MCP ${run}`, color: 'white', pgn: '1. e4 *' });
	await page.goto(`/decks/${deck.id}`);
	const move = (san: string) => page.getByRole('button', { name: san });
	await move('e4').click();
	await call('add_lines', { id: deck.id, pgn: '1. e4 c5 2. Nf3 *' });
	const comment = page.getByRole('tab', { name: 'Notes' });
	await comment.click();
	await page.getByRole('textbox').last().fill('Best by test');
	await page.getByRole('textbox').last().blur();
	await expect(page.getByText('Saved')).toBeVisible();
	expect((await call('get_deck', { id: deck.id })).pgn.trim()).toBe(
		'1. e4 { Best by test } c5 2. Nf3 *'
	);
	await call('delete_deck', { id: deck.id });

	// A game goes from Chess.com to a finished review.
	await install(page, 'Fake Stockfish');
	const engine = 'fake-stockfish';
	const { id: database } = await call('create_database', {
		username: `E2E-Fan-inbox-mcp-${run}`,
		since: '2024-01',
		until: '2024-02',
		mine: false
	});
	await expect
		.poll(
			async () =>
				(await call<{ sync: { last?: object } }>('get_database', { id: database })).sync.last
		)
		.toMatchObject({ imported: 5 });
	const { games } = await call<{ games: { id: string }[] }>('list_games', {
		database,
		opponent: 'omega'
	});
	const review = await call('start_review', { game: games[0].id, engine });
	await expect
		.poll(
			() =>
				call('get_review', { id: review.id }).then(
					(r) => r.status,
					() => 'preparing'
				),
			{
				timeout: 30_000
			}
		)
		.toBe('inbox');
	await page.goto(`/review/${review.id}`);
	await expect(page.getByRole('textbox', { name: /^Note on/ })).toHaveValue('');
	await call('write_note', { id: review.id, ply: 0, kind: 'own', text: 'From the AI' });
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(page.getByRole('textbox', { name: /^Note on/ })).toHaveValue('From the AI');
	await call('finish_review', { id: review.id });

	const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
	expect(await call('evaluate_position', { fen, engine })).toMatchObject({ engine });
	await call('delete_database', { id: database });
}

test('connect an app over MCP, use the tools, turn it off and on, and disconnect it', async ({
	page,
	baseURL
}) => {
	test.setTimeout(90_000);
	const name = `Test app ${test.info().repeatEachIndex}`;
	const url = `${baseURL}/mcp`;
	const app = await makeApp(name, url);

	// Off to begin with, for everyone.
	await page.goto('/settings');
	await flip(page, false);
	expect((await fetch(url, { method: 'POST' })).status).toBe(403);
	await page.reload();
	await expect(toggle(page)).not.toBeChecked();

	await flip(page, true);
	await expect(page.locator('code', { hasText: 'claude mcp add' })).toContainText(url);

	// The app is sent to the Connect page. Cancel leads back with a no.
	await expect(app.connect()).rejects.toBeInstanceOf(UnauthorizedError);
	const no = await answer(page, app, 'Cancel');
	expect(Object.fromEntries(no)).toEqual({ error: 'access_denied', state: 'some-state' });

	await page.goto(app.kept.visit!.href);
	await expect(page.getByRole('heading', { name: `Connect ${name}?` })).toBeVisible();
	const yes = await answer(page, app, 'Connect');
	expect(yes.get('state')).toBe('some-state');
	await app.transport().finishAuth(yes.get('code')!);

	const client = await app.connect();
	expect((await client.listTools()).tools.map((t) => t.name)).toContain('list_decks');
	await useTools(page, client);

	await page.goto('/settings');
	const row = page.getByRole('listitem').filter({ hasText: name });
	await expect(row).toContainText('Last used today');

	// Turned off, it's kept out but stays connected.
	await flip(page, false);
	await expect(client.listTools()).rejects.toThrow(/MCP is off/);
	await page.goto(app.kept.visit!.href);
	await expect(page.getByRole('heading', { name: 'MCP is off' })).toBeVisible();
	await page.goto('/settings');
	await flip(page, true);
	await client.listTools();

	await row.getByRole('button', { name: 'Disconnect' }).click();
	await row.getByRole('button', { name: `Disconnect ${name}` }).click();
	await expect(row).toHaveCount(0);
	await expect(client.listTools()).rejects.toBeInstanceOf(UnauthorizedError);

	// A request that isn't one gets nowhere.
	await page.goto('/authorize?client_id=nope');
	await expect(page.getByRole('heading', { name: 'Can’t connect' })).toBeVisible();
	await page.goto('/settings');
	await flip(page, false);
	app.close();
});
