import { z } from 'zod';
import { replay } from '../../games';
import { kindOf, noteKey } from '../../notes';
import { CAUSES, type Cause } from '../../targets';
import { usualEngine } from '../engine-refs';
import { databasesOf, getGame } from '../games';
import { listInboxItems } from '../inbox';
import {
	cancel,
	changeNotes,
	deleteReview,
	finish,
	getReview,
	listReviewed,
	pass,
	reviewAgain,
	reviewOfGame,
	setTarget
} from '../reviews';
import { getSetting } from '../settings';
import { reviewGame } from '../start-review';
import {
	deletes,
	engine,
	fail,
	lineFrom,
	numbered,
	ok,
	reads,
	result,
	sets,
	speed,
	type AddTools
} from './tool';

const outcome = z.enum(['solved', 'hinted', 'missed']);
const filter = { speed: speed.optional(), result: result.optional() };

type Review = NonNullable<ReturnType<typeof getReview>>;

export const reviewTools: AddTools = (server, db) => {
	const id = z.string().describe('Review id');
	/** Runs `fn` on a review that's prepared, or says why it can't. */
	const withReview = (id: string, fn: (r: Review) => ReturnType<typeof ok>) => {
		const r = getReview(db, id);
		if (!r) return fail(`No review with id ${id}`);
		if (r.status === 'waiting') return fail('The review is still being prepared.');
		return fn(r);
	};

	server.registerTool(
		'list_inbox',
		{
			description:
				'Lists what’s waiting for the user: decks to practice and games to review, newest first. Filtering leaves only games.',
			inputSchema: filter,
			annotations: reads
		},
		({ speed, result }) => ok(listInboxItems(db, { timeClass: speed, result }))
	);

	server.registerTool(
		'list_reviews',
		{
			description:
				'Lists finished reviews, latest first, with how many critical moments and notes each has and how its first note starts.',
			inputSchema: {
				...filter,
				text: z.string().trim().optional().describe('Found in the opponent’s name or in a note'),
				limit: z.number().int().min(1).max(200).default(50)
			},
			annotations: reads
		},
		({ speed, result, text, limit }) => {
			const reviews = listReviewed(db, { timeClass: speed, result, text });
			return ok({ total: reviews.length, reviews: reviews.slice(0, limit) });
		}
	);

	server.registerTool(
		'start_review',
		{
			description:
				'Puts a game in the inbox to review, analysing it first if it isn’t yet, which takes a while. A game that has a review keeps it; use review_again for a new one.',
			inputSchema: {
				game: z.string().describe('Game id, from list_games'),
				database: z
					.string()
					.optional()
					.describe('The database whose player it’s reviewed as, if several have the game'),
				engine
			},
			annotations: sets
		},
		async ({ game, database, engine }) => {
			const from = database ?? databasesOf(db, game)[0]?.id;
			const picked = engine ?? (await usualEngine(getSetting(db, 'analysisEngine')))?.id ?? '';
			const started = from ? await reviewGame(db, from, game, picked) : undefined;
			if (!started) return fail(`No game with id ${game}${database ? ' in that database' : ''}`);
			if (started.error) return fail(started.error);
			const r = reviewOfGame(db, game);
			return ok({ id: r?.id, status: r?.status === 'waiting' ? 'preparing' : r?.status });
		}
	);

	server.registerTool(
		'get_review',
		{
			description:
				'Gets a review: its notes, and its critical moments, the user’s costliest mistakes and missed chances, with the engine’s better lines and how each went. The app has the user look on their own first, so ask before giving the engine’s answers away. get_game has the whole game.',
			inputSchema: { id },
			annotations: reads
		},
		({ id }) =>
			withReview(id, (r) => {
				const { moves } = getGame(db, r.gameId, '')!;
				const { fens } = replay(moves);
				const move = (ply: number) => (ply ? numbered(ply, moves[ply - 1]) : 'the whole game');
				return ok({
					id,
					game: r.gameId,
					side: r.side,
					status: r.status,
					reviewedAt: r.reviewedAt,
					notes: Object.entries(r.notes)
						.map(([key, text]) => ({
							ply: parseInt(key),
							move: move(parseInt(key)),
							kind: kindOf(key),
							text
						}))
						.sort((a, b) => a.ply - b.ply),
					moments: r.targets.map((t) => ({
						id: t.id,
						ply: t.ply,
						move: move(t.ply),
						kind: t.kind,
						class: t.class,
						/** Winning chances given away, 0–100. */
						loss: Math.round(t.loss),
						fen: fens[t.ply - 1],
						better: t.lines?.better.slice(0, 3).map((l) => lineFrom(fens[t.ply - 1], l.pv)),
						refuted:
							t.lines?.refutation['']?.[0] && lineFrom(fens[t.ply], t.lines.refutation[''][0].pv),
						refutation: t.refutation,
						found: t.better,
						cause: t.cause,
						lesson: t.lesson
					}))
				});
			})
	);

	server.registerTool(
		'write_note',
		{
			description:
				'Writes a note on a move of a review, or on the whole game, replacing the one of that kind there; empty text deletes it. Read the review first: to add to a note, send all of its text.',
			inputSchema: {
				id,
				ply: z.number().int().min(0).describe('The move’s ply, from 1; 0 is the whole game'),
				text: z.string().max(10_000),
				kind: z
					.enum(['own', 'engine'])
					.default('engine')
					.describe(
						'`own` is what the user thought before seeing the engine; `engine` is written with its analysis'
					)
			},
			annotations: { destructiveHint: true, idempotentHint: true }
		},
		({ id, ply, text, kind }) =>
			withReview(id, (r) => {
				const { moves } = getGame(db, r.gameId, '')!;
				if (ply > moves.length) return fail(`The game has only ${moves.length} plies`);
				changeNotes(db, id, { [noteKey(ply, kind)]: text });
				return ok({ move: ply ? numbered(ply, moves[ply - 1]) : 'the whole game', kind, text });
			})
	);

	server.registerTool(
		'record_moment',
		{
			description:
				'Records how the user did on a critical moment and why it went wrong in the game. Once every moment has a cause, the review is finished.',
			inputSchema: {
				id,
				moment: z.number().int().describe('The moment’s id, from get_review'),
				found: outcome.describe('Whether they found a better move'),
				refutation: outcome
					.optional()
					.describe('For a mistake: whether they found how it’s punished'),
				cause: z
					.enum(CAUSES.map((c) => c.id) as [Cause, ...Cause[]])
					.describe(CAUSES.map((c) => `${c.id}: ${c.label}`).join('; ')),
				lesson: z.string().trim().max(500).optional()
			},
			annotations: sets
		},
		({ id, moment, found, refutation, cause, lesson }) =>
			withReview(id, () => {
				const left = setTarget(db, id, moment, {
					refutation: refutation ?? null,
					better: found,
					cause,
					lesson: lesson || null
				});
				return left === undefined
					? fail(`The review has no moment with id ${moment}`)
					: ok({ left, finished: left === 0 });
			})
	);

	server.registerTool(
		'finish_review',
		{
			description: 'Marks a review done: it leaves the inbox and is kept with its notes.',
			inputSchema: { id },
			annotations: sets
		},
		({ id }) =>
			withReview(id, (r) => {
				if (r.status !== 'reviewed') finish(db, id);
				return ok({ finished: id });
			})
	);

	server.registerTool(
		'pass_review',
		{
			description:
				'Takes a game out of the inbox without reviewing it, deleting any notes on it. It can still be reviewed later.',
			inputSchema: { id },
			annotations: deletes
		},
		({ id }) =>
			withReview(id, (r) => {
				if (r.status !== 'inbox') return fail('Only a review in the inbox can be passed on.');
				pass(db, id);
				return ok({ passed: id });
			})
	);

	server.registerTool(
		'cancel_review',
		{
			description:
				'Throws away the notes of a review under way. The game stays in the inbox, unless it was being reviewed again: then only the finished review is left.',
			inputSchema: { id },
			annotations: deletes
		},
		({ id }) =>
			withReview(id, (r) => {
				if (r.status !== 'inbox') return fail('The review is finished already.');
				return ok({ cancelled: id, finishedReview: cancel(db, id) });
			})
	);

	server.registerTool(
		'review_again',
		{
			description:
				'Starts a new review of a finished review’s game, with the same critical moments, beside the finished one.',
			inputSchema: { id }
		},
		({ id }) =>
			withReview(id, () => {
				const again = reviewAgain(db, id);
				return again ? ok({ id: again }) : fail('There’s nothing to review again.');
			})
	);

	server.registerTool(
		'delete_review',
		{
			description: 'Deletes a review and its notes, finished or not. This cannot be undone.',
			inputSchema: { id },
			annotations: deletes
		},
		({ id }) => {
			if (!getReview(db, id)) return fail(`No review with id ${id}`);
			deleteReview(db, id);
			return ok({ deleted: id });
		}
	);
};
