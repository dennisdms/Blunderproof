import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { createCode, findClient } from '#lib/server/oauth.js';
import { getSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

/** What the app asks for in the address, if it's a request we can answer. */
function requested(params: URLSearchParams) {
	const redirectUri = params.get('redirect_uri') ?? '';
	const client = findClient(db(), params.get('client_id') ?? '', redirectUri);
	const challenge = params.get('code_challenge');
	if (
		!client ||
		!challenge ||
		params.get('response_type') !== 'code' ||
		params.get('code_challenge_method') !== 'S256'
	) {
		return undefined;
	}
	return { client, redirectUri, challenge, state: params.get('state') };
}

export const load: PageServerLoad = ({ url, setHeaders }) => {
	// Not inside another site's page, which could trick you into connecting an app.
	setHeaders({ 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
	return { on: getSetting(db(), 'mcp'), app: requested(url.searchParams)?.client.name };
};

export const actions: Actions = {
	/** Sends you back to the app: with a code when you connect it, else with your no. */
	default: async ({ request, url }) => {
		const r = requested(url.searchParams);
		if (!r || !getSetting(db(), 'mcp')) return fail(400);
		const back = new URL(r.redirectUri);
		if ((await request.formData()).get('decision') === 'connect') {
			back.searchParams.set('code', createCode(db(), r.client.id, r.redirectUri, r.challenge));
		} else {
			back.searchParams.set('error', 'access_denied');
		}
		if (r.state !== null) back.searchParams.set('state', r.state);
		redirect(303, back, { external: [back.origin] });
	}
};
