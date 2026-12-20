import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getReview, setNotes } from '#lib/server/reviews.js';
import type { RequestHandler } from './$types';

/** Saves what you were thinking, `{ [ply]: note }`. */
export const PUT: RequestHandler = async ({ params, request }) => {
	if (!getReview(db(), params.game)) error(404, 'Not in Review');
	const body = (await request.json().catch(() => null)) as unknown;
	if (!body || typeof body !== 'object' || Array.isArray(body)) error(400, 'Bad notes');
	const notes = Object.fromEntries(
		Object.entries(body).filter(
			([ply, note]) => /^\d+$/.test(ply) && typeof note === 'string' && note.trim()
		)
	) as Record<string, string>;
	setNotes(db(), params.game, notes);
	return new Response(null, { status: 204 });
};
