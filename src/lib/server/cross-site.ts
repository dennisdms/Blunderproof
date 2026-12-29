/** What a form, or a link's ping, can send to another site without the browser asking it first. */
const SIMPLE = [
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain',
	'text/ping',
	'application/x-sveltekit-formdata'
];

/**
 * Whether another site's page may have sent the request, posing as one of ours. SvelteKit has this
 * check too, but for every address or none, and apps connecting over MCP post a form to `/token`
 * from no page at all. What that takes is a code no other site has.
 */
export function isCrossSite(request: Request, url: URL): boolean {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
	if (url.pathname === '/token') return false;
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
	return (!type || SIMPLE.includes(type)) && request.headers.get('origin') !== url.origin;
}
