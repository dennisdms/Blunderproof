import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { finish, getReview } from '#lib/server/reviews.js';
import type { RequestHandler } from './$types';

/** Marks the review done; one already done keeps its date. */
export const POST: RequestHandler = ({ params }) => {
	const review = getReview(db(), params.id);
	if (!review) error(404, 'Not in Review');
	if (review.status !== 'reviewed') finish(db(), params.id);
	return new Response(null, { status: 204 });
};
