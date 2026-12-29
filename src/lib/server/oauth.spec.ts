import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb } from './db/open';
import {
	createCode,
	disconnectApp,
	exchangeCode,
	findClient,
	listApps,
	registerClient,
	useToken
} from './oauth';

const REDIRECT = 'http://localhost:4000/callback';
const verifier = 'a-verifier';
const challenge = createHash('sha256').update(verifier).digest('base64url');

function setup() {
	const db = openDb(':memory:');
	const client = registerClient(db, 'Claude Code', [REDIRECT])!;
	const code = (now?: Date) => createCode(db, client.id, REDIRECT, challenge, now);
	const swap = (code: string, over = {}, now?: Date) =>
		exchangeCode(db, { code, clientId: client.id, redirectUri: REDIRECT, verifier, ...over }, now);
	const uses = (token: string) =>
		useToken(db, new Request('http://x/mcp', { headers: { authorization: `Bearer ${token}` } }));
	return { db, client, code, swap, uses };
}

describe('oauth', () => {
	it('connects an app until it’s disconnected', () => {
		const { db, code, swap, uses } = setup();
		const token = swap(code())!;
		expect(listApps(db)).toMatchObject([{ name: 'Claude Code', lastUsedAt: null }]);
		expect(uses(token)).toBe(true);
		expect(uses('bp_other')).toBe(false);
		const [app] = listApps(db);
		expect(app.lastUsedAt).toBeInstanceOf(Date);
		disconnectApp(db, app.id);
		expect(uses(token)).toBe(false);
		expect(listApps(db)).toEqual([]);
	});

	it('replaces an app’s token when it connects again', () => {
		const { db, code, swap, uses } = setup();
		const first = swap(code())!;
		const second = swap(code())!;
		expect([uses(first), uses(second)]).toEqual([false, true]);
		expect(listApps(db)).toHaveLength(1);
	});

	it('takes a code once, in time, and only from who asked for it', () => {
		const { code, swap } = setup();
		const once = code();
		expect(swap(once)).toBeDefined();
		expect(swap(once)).toBeUndefined();
		expect(swap(code(), { verifier: 'wrong' })).toBeUndefined();
		expect(swap(code(), { clientId: 'other' })).toBeUndefined();
		expect(swap(code(), { redirectUri: 'http://localhost:1/callback' })).toBeUndefined();
		const now = Date.now();
		expect(swap(code(new Date(now)), {}, new Date(now + 6 * 60_000))).toBeUndefined();
	});

	it('only sends you back to your own machine, on any port', () => {
		const { db, client } = setup();
		for (const uri of ['https://evil.example/cb', 'http://localhost.evil.example/cb', 'nope']) {
			expect(registerClient(db, 'x', [uri])).toBeUndefined();
			expect(findClient(db, client.id, uri)).toBeUndefined();
		}
		expect(registerClient(db, 'x', [])).toBeUndefined();
		expect(findClient(db, client.id, 'http://localhost:5555/callback')?.name).toBe('Claude Code');
		expect(findClient(db, client.id, 'http://localhost:4000/other')).toBeUndefined();
		expect(findClient(db, 'nope', REDIRECT)).toBeUndefined();
	});
});
