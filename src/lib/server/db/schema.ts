import {
	blob,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	unique
} from 'drizzle-orm/sqlite-core';
import type { Rating, State } from '../../srs';
import type { Tree } from '../../tree';

export const deck = sqliteTable('deck', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	color: text('color', { enum: ['white', 'black'] }).notNull(),
	tree: text('tree', { mode: 'json' }).$type<Tree>().notNull().default({ children: [] }),
	newPerDay: integer('new_per_day').notNull().default(20),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type Deck = typeof deck.$inferSelect;

/** One flash card per deck position the deck's color must answer; scheduling fields follow ts-fsrs. */
export const card = sqliteTable(
	'card',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		deckId: text('deck_id')
			.notNull()
			.references(() => deck.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		due: integer('due', { mode: 'timestamp_ms' }).notNull(),
		stability: real('stability').notNull(),
		difficulty: real('difficulty').notNull(),
		scheduledDays: integer('scheduled_days').notNull(),
		learningSteps: integer('learning_steps').notNull(),
		reps: integer('reps').notNull(),
		lapses: integer('lapses').notNull(),
		state: integer('state').$type<State>().notNull(),
		lastReview: integer('last_review', { mode: 'timestamp_ms' })
	},
	(t) => [unique().on(t.deckId, t.key)]
);

export type CardRow = typeof card.$inferSelect;

export const reviewLog = sqliteTable(
	'review_log',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		cardId: text('card_id')
			.notNull()
			.references(() => card.id, { onDelete: 'cascade' }),
		rating: integer('rating').$type<Rating>().notNull(),
		state: integer('state').$type<State>().notNull(),
		due: integer('due', { mode: 'timestamp_ms' }).notNull(),
		stability: real('stability').notNull(),
		difficulty: real('difficulty').notNull(),
		scheduledDays: integer('scheduled_days').notNull(),
		learningSteps: integer('learning_steps').notNull(),
		review: integer('review', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('review_log_card').on(t.cardId)]
);

/** A chess engine you added: a UCI engine that runs in the browser as a Web Worker. */
export const engine = sqliteTable('engine', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	/** The file the worker is started from; the others sit beside it. */
	entry: text('entry').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type Engine = typeof engine.$inferSelect;

export const engineFile = sqliteTable(
	'engine_file',
	{
		engineId: text('engine_id')
			.notNull()
			.references(() => engine.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		size: integer('size').notNull(),
		data: blob('data', { mode: 'buffer' }).notNull()
	},
	(t) => [primaryKey({ columns: [t.engineId, t.name] })]
);
