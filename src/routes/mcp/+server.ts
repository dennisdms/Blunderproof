import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { MCP_TOKEN } from '$app/env/private';
import { db } from '#lib/server/db/index.js';
import { mcpServer } from '#lib/server/mcp.js';
import type { RequestHandler } from './$types';

// Stateless: every request gets its own server and transport, so nothing is kept between calls.
const handle: RequestHandler = async ({ request }) => {
	if (MCP_TOKEN && request.headers.get('authorization') !== `Bearer ${MCP_TOKEN}`) {
		return new Response('Unauthorized', {
			status: 401,
			headers: { 'WWW-Authenticate': 'Bearer' }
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
