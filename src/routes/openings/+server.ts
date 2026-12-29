import { error, json } from '@sveltejs/kit';
import { bookAt } from '#lib/server/openings/index.js';
import type { RequestHandler } from './$types';

/** The opening the moves in `moves`, as SAN with spaces between, lead to, and the known moves there. */
export const GET: RequestHandler = ({ url }) => {
	const sans = (url.searchParams.get('moves') ?? '').split(' ').filter(Boolean);
	const book = bookAt(sans);
	if (!book) error(400, 'Not legal moves');
	return json(book);
};
