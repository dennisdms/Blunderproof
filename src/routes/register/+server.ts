import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { registerClient } from '#lib/server/oauth.js';
import { getSetting } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

/** An app registers itself, to connect over MCP (RFC 7591). */
export const POST: RequestHandler = async ({ request }) => {
	if (!getSetting(db(), 'mcp')) {
		return json(
			{ error: 'access_denied', error_description: 'MCP is off in Blunderproof’s Settings' },
			{ status: 403 }
		);
	}
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const uris: unknown = body?.redirect_uris;
	const name = typeof body?.client_name === 'string' ? body.client_name.trim().slice(0, 100) : '';
	const client =
		Array.isArray(uris) && uris.every((u) => typeof u === 'string')
			? registerClient(db(), name || 'An app', uris)
			: undefined;
	if (!client) {
		return json(
			{
				error: 'invalid_redirect_uri',
				error_description: 'Only apps sent back to http://localhost or http://127.0.0.1 can connect'
			},
			{ status: 400 }
		);
	}
	return json(
		{
			client_id: client.id,
			client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
			client_name: client.name,
			redirect_uris: client.redirectUris,
			grant_types: ['authorization_code'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none'
		},
		{ status: 201 }
	);
};
