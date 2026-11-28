import { error, json } from '@sveltejs/kit';
import { reviewCard } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { Rating, type Grade } from '#lib/srs.js';
import type { RequestHandler } from './$types';

const grades: unknown[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export const POST: RequestHandler = async ({ params, request }) => {
	const body = (await request.json()) as { key?: unknown; rating?: unknown };
	if (typeof body.key !== 'string' || !grades.includes(body.rating)) error(400, 'Bad review');
	const card = reviewCard(db(), params.id, body.key, body.rating as Grade);
	if (!card) error(404, 'Card not found');
	return json({ card });
};
