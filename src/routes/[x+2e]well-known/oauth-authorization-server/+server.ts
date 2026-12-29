import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Where apps connecting over MCP register, send you to allow them, and get a token (RFC 8414). */
export const GET: RequestHandler = ({ url: { origin } }) =>
	json({
		issuer: origin,
		authorization_endpoint: `${origin}/authorize`,
		token_endpoint: `${origin}/token`,
		registration_endpoint: `${origin}/register`,
		response_types_supported: ['code'],
		grant_types_supported: ['authorization_code'],
		code_challenge_methods_supported: ['S256'],
		token_endpoint_auth_methods_supported: ['none']
	});
