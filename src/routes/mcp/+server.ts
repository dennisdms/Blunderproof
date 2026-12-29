import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { db } from '#lib/server/db/index.js';
import { mcpServer } from '#lib/server/mcp.js';
import { useToken } from '#lib/server/oauth.js';
import { getSetting } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

// Stateless: every request gets its own server and transport, so nothing is kept between calls.
const handle: RequestHandler = async ({ request, url }) => {
	if (!getSetting(db(), 'mcp')) {
		return new Response('MCP is off. Turn it on in Blunderproof’s Settings.', { status: 403 });
	}
	// Apps send no Origin, or ours; another site's page would send its own.
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) {
		return new Response('Requests from other sites are forbidden', { status: 403 });
	}
	if (!useToken(db(), request)) {
		// Tells the app where to send you to connect it.
		const metadata = `${url.origin}/.well-known/oauth-protected-resource`;
		return new Response('Connect this app first', {
			status: 401,
			headers: { 'WWW-Authenticate': `Bearer resource_metadata="${metadata}"` }
		});
	}
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true
	});
	await mcpServer(db()).connect(transport);
	return transport.handleRequest(request);
};

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
