import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Says that tokens for `/mcp` come from this app itself (RFC 9728), with or without `/mcp` after it. */
export const GET: RequestHandler = ({ params, url: { origin } }) => {
	if (params.path && params.path !== 'mcp') error(404, 'Not found');
	return json({
		resource: `${origin}/mcp`,
		authorization_servers: [origin],
		bearer_methods_supported: ['header']
	});
};
