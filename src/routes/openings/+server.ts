import { error, json } from '@sveltejs/kit';
import { OPENINGS_DB } from '$app/env/private';
import { bookAt } from '#lib/server/openings/index.js';
import { playedFrom } from '#lib/server/openings/played.js';
import type { RequestHandler } from './$types';

/** The opening the moves in `moves`, as SAN with spaces between, lead to, and the known moves there. */
export const GET: RequestHandler = ({ url }) => {
	const sans = (url.searchParams.get('moves') ?? '').split(' ').filter(Boolean);
	const book = bookAt(sans, playedFrom(OPENINGS_DB));
	if (!book) error(400, 'Not legal moves');
	return json(book);
};
