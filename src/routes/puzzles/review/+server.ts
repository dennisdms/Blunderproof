import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { reviewPuzzle } from '#lib/server/puzzles.js';
import { Rating, type Grade } from '#lib/srs.js';
import type { RequestHandler } from './$types';

const grades: unknown[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json()) as { id?: unknown; rating?: unknown };
	if (typeof body.id !== 'string' || !grades.includes(body.rating)) error(400, 'Bad review');
	const card = reviewPuzzle(db(), body.id, body.rating as Grade);
	if (!card) error(404, 'Puzzle not found');
	return json({ card });
};
