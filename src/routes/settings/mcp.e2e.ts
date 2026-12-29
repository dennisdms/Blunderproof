import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, test, type Page } from '@playwright/test';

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

test('connect an app over MCP, turn it off and on, and disconnect it', async ({
	page,
	baseURL
}) => {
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
