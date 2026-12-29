import { createHash, randomBytes } from 'node:crypto';
import { desc, eq, lt } from 'drizzle-orm';
import type { Db } from './db/open';
import { mcpClient, mcpCode, mcpToken } from './db/schema';

/*
 * Sign-in for apps that connect over MCP, as its spec lays out: an app registers itself (/register),
 * you allow it (/authorize), and it swaps the code it's sent back with for a token (/token). Only
 * apps on your own machine: they're sent back to a loopback address. Tokens last until you
 * disconnect the app in Settings.
 */

const CODE_MS = 5 * 60 * 1000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');

function isLoopback(uri: string): boolean {
	const url = URL.parse(uri);
	return url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

/** A loopback address may use any port (RFC 8252 §7.3): the app takes a free one each time. */
function sameRedirect(registered: string, requested: string): boolean {
	const a = new URL(registered);
	const b = new URL(requested);
	return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export function registerClient(db: Db, name: string, redirectUris: string[]) {
	if (redirectUris.length === 0 || !redirectUris.every(isLoopback)) return undefined;
	return db
		.insert(mcpClient)
		.values({ id: randomBytes(16).toString('base64url'), name, redirectUris })
		.returning()
		.get();
}

/** The app, if it registered and with this address to be sent back to. */
export function findClient(db: Db, id: string, redirectUri: string) {
	const client = db.select().from(mcpClient).where(eq(mcpClient.id, id)).get();
	if (!client || !isLoopback(redirectUri)) return undefined;
	return client.redirectUris.some((r) => sameRedirect(r, redirectUri)) ? client : undefined;
}

/** A code for the app to swap for a token, once and soon. */
export function createCode(
	db: Db,
	clientId: string,
	redirectUri: string,
	challenge: string,
	now = new Date()
): string {
	const code = secret();
	db.delete(mcpCode).where(lt(mcpCode.expiresAt, now)).run();
	db.insert(mcpCode)
		.values({
			hash: sha256(code),
			clientId,
			redirectUri,
			challenge,
			expiresAt: new Date(now.getTime() + CODE_MS)
		})
		.run();
	return code;
}

/** Swaps a code for a token, in place of any the app had. Nothing if the request doesn't match. */
export function exchangeCode(
	db: Db,
	r: { code: string; clientId: string; redirectUri: string; verifier: string },
	now = new Date()
): string | undefined {
	return db.transaction((tx) => {
		// Taken at the first try, right or wrong.
		const row = tx
			.delete(mcpCode)
			.where(eq(mcpCode.hash, sha256(r.code)))
			.returning()
			.get();
		const challenge = createHash('sha256').update(r.verifier).digest('base64url');
		if (
			!row ||
			row.expiresAt < now ||
			row.clientId !== r.clientId ||
			row.redirectUri !== r.redirectUri ||
			row.challenge !== challenge
		) {
			return undefined;
		}
		const token = `bp_${secret()}`;
		tx.delete(mcpToken).where(eq(mcpToken.clientId, row.clientId)).run();
		tx.insert(mcpToken)
			.values({ clientId: row.clientId, hash: sha256(token) })
			.run();
		return token;
	});
}

/** Whether the request comes from a connected app, noting that the app was used. */
export function useToken(db: Db, request: Request, now = new Date()): boolean {
	const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
	if (!token) return false;
	return (
		db
			.update(mcpToken)
			.set({ lastUsedAt: now })
			.where(eq(mcpToken.hash, sha256(token)))
			.run().changes > 0
	);
}

/** The connected apps, latest first. */
export const listApps = (db: Db) =>
	db
		.select({ id: mcpToken.id, name: mcpClient.name, lastUsedAt: mcpToken.lastUsedAt })
		.from(mcpToken)
		.innerJoin(mcpClient, eq(mcpToken.clientId, mcpClient.id))
		.orderBy(desc(mcpToken.id))
		.all();

export const disconnectApp = (db: Db, id: number) =>
	db.delete(mcpToken).where(eq(mcpToken.id, id)).run();
