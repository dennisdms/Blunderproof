import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { formText } from '#lib/server/form.js';
import { exchangeCode } from '#lib/server/oauth.js';
import { getSetting } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

/** Swaps the code an app was sent back with for its token. */
export const POST: RequestHandler = async ({ request }) => {
	const data = await request.formData().catch(() => new FormData());
	if (data.get('grant_type') !== 'authorization_code') {
		return json({ error: 'unsupported_grant_type' }, { status: 400 });
	}
	const token =
		getSetting(db(), 'mcp') &&
		exchangeCode(db(), {
			code: formText(data, 'code'),
			clientId: formText(data, 'client_id'),
			redirectUri: formText(data, 'redirect_uri'),
			verifier: formText(data, 'code_verifier')
		});
	if (!token) return json({ error: 'invalid_grant' }, { status: 400 });
	return json(
		{ access_token: token, token_type: 'Bearer' },
		{ headers: { 'cache-control': 'no-store' } }
	);
};
