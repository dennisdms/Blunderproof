import { makeFen } from 'chessops/fen';
import { z } from 'zod';
import { formatInterval, previewIntervals, Rating, State } from '../../srs';
import { nodeAt, positionAt, sansAt } from '../../tree';
import { deckStats, practiceQueue, reviewCard } from '../cards';
import { getDeck, passDeck } from '../decks';
import { fail, movetext, ok, reads, sets, type AddTools } from './tool';

const GRADES = {
	again: Rating.Again,
	hard: Rating.Hard,
	good: Rating.Good,
	easy: Rating.Easy
} as const;

export const practiceTools: AddTools = (server, db) => {
	const deck = z.string().describe('Deck id, from list_decks');

	server.registerTool(
		'get_practice_cards',
		{
			description:
				'Gets cards to practice today from a deck, shuffled: positions where it’s the user’s move, with the answer. Show the position, let the user answer first, then grade_card. `intervals` says when each grade brings the card back.',
			inputSchema: { deck, limit: z.number().int().min(1).max(50).default(10) },
			annotations: reads
		},
		({ deck: id, limit }) => {
			const d = getDeck(db, id);
			if (!d) return fail(`No deck with id ${id}`);
			const queue = practiceQueue(db, d);
			return ok({
				waiting: queue.length,
				color: d.color,
				cards: queue.slice(0, limit).map(({ key, path, card }) => {
					const answer = nodeAt(d.tree, path).children[0];
					const i = previewIntervals(card);
					return {
						key,
						line: movetext(sansAt(d.tree, path)),
						fen: makeFen(positionAt(d.tree, path).pos.toSetup()),
						answer: answer.san,
						comment: answer.comment,
						new: card.state === State.New,
						intervals: { again: i[1], hard: i[2], good: i[3], easy: i[4] }
					};
				})
			});
		}
	);

	server.registerTool(
		'grade_card',
		{
			description:
				'Records how the user answered a card, once per answer, and schedules it: again (wrong), hard, good or easy.',
			inputSchema: {
				deck,
				key: z.string().describe('The card’s key, from get_practice_cards'),
				grade: z.enum(['again', 'hard', 'good', 'easy'])
			}
		},
		({ deck: id, key, grade }) => {
			const d = getDeck(db, id);
			if (!d) return fail(`No deck with id ${id}`);
			const now = new Date();
			const card = reviewCard(db, id, key, GRADES[grade], now);
			if (!card) return fail('The deck has no such card');
			return ok({
				due: card.due,
				in: formatInterval(card.due.getTime() - now.getTime()),
				stats: deckStats(db, d)
			});
		}
	);

	server.registerTool(
		'pass_deck',
		{
			description:
				'Leaves practicing a deck for another day: it’s out of the inbox until tomorrow, and its cards stay due.',
			inputSchema: { deck },
			annotations: sets
		},
		({ deck: id }) => {
			if (!getDeck(db, id)) return fail(`No deck with id ${id}`);
			passDeck(db, id);
			return ok({ passed: id });
		}
	);
};
