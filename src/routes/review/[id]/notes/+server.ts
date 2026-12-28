import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { isNoteKey, type Notes } from '#lib/notes.js';
import { getReview, setNotes } from '#lib/server/reviews.js';
import type { RequestHandler } from './$types';

/** Saves the notes, `{ [ply]: note }`, with those written with the engine under `<ply>e`. */
export const PUT: RequestHandler = async ({ params, request }) => {
	if (!getReview(db(), params.id)) error(404, 'Not in Review');
	const body = (await request.json().catch(() => null)) as unknown;
	if (!body || typeof body !== 'object' || Array.isArray(body)) error(400, 'Bad notes');
	const notes: Notes = Object.fromEntries<string>(
		Object.entries(body).filter(
			([key, note]) => isNoteKey(key) && typeof note === 'string' && note.trim()
		)
	);
	setNotes(db(), params.id, notes);
	return new Response(null, { status: 204 });
};
