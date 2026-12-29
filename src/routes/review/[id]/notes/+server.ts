import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { isNoteKey, type Notes } from '#lib/notes.js';
import { changeNotes } from '#lib/server/reviews.js';
import type { RequestHandler } from './$types';

/**
 * Saves notes that changed, `{ [ply]: note }`, with those written with the engine under `<ply>e`;
 * an empty one is deleted. The others stay as they are.
 */
export const PATCH: RequestHandler = async ({ params, request }) => {
	const body = (await request.json().catch(() => null)) as unknown;
	if (!body || typeof body !== 'object' || Array.isArray(body)) error(400, 'Bad notes');
	const changes: Notes = Object.fromEntries<string>(
		Object.entries(body).filter(([key, note]) => isNoteKey(key) && typeof note === 'string')
	);
	if (!changeNotes(db(), params.id, changes)) error(404, 'Not in Review');
	return new Response(null, { status: 204 });
};
