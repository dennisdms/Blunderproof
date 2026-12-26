import { json } from '@sveltejs/kit';
import { clearQueued } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { serverQueue } from '#lib/server/queue.js';
import type { RequestHandler } from './$types';

/** What the server is working on, what's waiting, and what's scheduled. */
export const GET: RequestHandler = () => json(serverQueue(db()));

/** Removes every waiting analysis; the one running finishes. */
export const DELETE: RequestHandler = () => {
	clearQueued(db());
	return new Response(null, { status: 204 });
};
