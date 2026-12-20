import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { setTarget } from '#lib/server/reviews.js';
import { isCause } from '#lib/targets.js';
import type { RequestHandler } from './$types';

const outcomes: unknown[] = ['solved', 'hinted', 'missed'];

/** Records how a critical moment went: `{ refutation, better, cause, lesson }`. */
export const POST: RequestHandler = async ({ params, request }) => {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const lesson = typeof body.lesson === 'string' ? body.lesson.trim().slice(0, 500) : '';
	if (
		!(body.refutation === null || outcomes.includes(body.refutation)) ||
		!outcomes.includes(body.better) ||
		!isCause(body.cause)
	) {
		error(400, 'Bad result');
	}
	const left = setTarget(db(), params.game, Number(params.target), {
		refutation: body.refutation as never,
		better: body.better as never,
		cause: body.cause,
		lesson: lesson || null
	});
	if (left === undefined) error(404, 'No such moment');
	return json({ left });
};
