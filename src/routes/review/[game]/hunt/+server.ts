import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getReview, setHunt } from '#lib/server/reviews.js';
import type { RequestHandler } from './$types';

const plies = (value: unknown) =>
	Array.isArray(value) && value.every((p) => Number.isInteger(p) && p > 0)
		? (value as number[])
		: undefined;

/** Records the moves you marked: `{ first, second }`, as plies. */
export const POST: RequestHandler = async ({ params, request }) => {
	if (!getReview(db(), params.game)) error(404, 'Not in Review');
	const body = (await request.json().catch(() => ({}))) as { first?: unknown; second?: unknown };
	const first = plies(body.first);
	const second = plies(body.second ?? []);
	if (!first || !second) error(400, 'Bad marks');
	setHunt(db(), params.game, first, second);
	return new Response(null, { status: 204 });
};
