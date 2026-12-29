import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	unique
} from 'drizzle-orm/sqlite-core';
import type { Rating, State } from '../../srs';
import type { MoveClass, PositionEval } from '../../review';
import type { Cause, MomentLines } from '../../targets';
import type { Tree } from '../../tree';

export const deck = sqliteTable('deck', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	color: text('color', { enum: ['white', 'black'] }).notNull(),
	tree: text('tree', { mode: 'json' }).$type<Tree>().notNull().default({ children: [] }),
	/** Goes up each time the tree is saved, to tell when it changed since you loaded it. */
	version: integer('version').notNull().default(0),
	newPerDay: integer('new_per_day').notNull().default(20),
	/** When you last passed on practicing it: it's out of the Inbox for the rest of that day. */
	passedAt: integer('passed_at', { mode: 'timestamp_ms' }),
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

/** A collection of games from a source: for now, one Chess.com player's games. */
export const database = sqliteTable('database', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	source: text('source', { enum: ['chesscom'] }).notNull(),
	/** The player on the source whose games these are. */
	username: text('username').notNull(),
	/** The player is you: Home is about these games. */
	mine: integer('mine', { mode: 'boolean' }).notNull().default(false),
	/** The time classes imported, e.g. `blitz`. */
	timeClasses: text('time_classes', { mode: 'json' }).$type<string[]>().notNull(),
	/** The first month imported, as `YYYY-MM`. */
	since: text('since').notNull(),
	/** The last month imported, as `YYYY-MM`; Sync starts again from it. */
	syncedThrough: text('synced_through'),
	/** When the last sync finished without error. */
	syncedAt: integer('synced_at', { mode: 'timestamp' }),
	/** Synced on the server every hour. */
	autoSync: integer('auto_sync', { mode: 'boolean' }).notNull().default(false),
	/** Why the last sync failed, until one succeeds. */
	syncError: text('sync_error'),
	syncErrorAt: integer('sync_error_at', { mode: 'timestamp' }),
	/** Games a sync adds are analysed with `analysisEngine`. */
	autoAnalyze: integer('auto_analyze', { mode: 'boolean' }).notNull().default(false),
	/** Games a sync adds go to Review once analysed, with `analysisEngine` if need be. */
	autoReview: integer('auto_review', { mode: 'boolean' }).notNull().default(false),
	analysisEngine: text('analysis_engine'),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type Database = typeof database.$inferSelect;

/** A played game, stored once however many databases have it. */
export const game = sqliteTable(
	'game',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		source: text('source', { enum: ['pgn', 'chesscom'] }).notNull(),
		/** What makes a game the same one when it's imported again: its link, or a hash of it. */
		key: text('key').notNull().unique(),
		white: text('white').notNull(),
		black: text('black').notNull(),
		whiteElo: integer('white_elo'),
		blackElo: integer('black_elo'),
		/** `1-0`, `0-1`, `1/2-1/2` or `*`. */
		result: text('result').notNull(),
		/** As PGN gives it, e.g. `600+5`. */
		timeControl: text('time_control'),
		playedAt: integer('played_at', { mode: 'timestamp_ms' }),
		/** The main line, as SAN. */
		moves: text('moves', { mode: 'json' }).$type<string[]>().notNull(),
		/** Seconds left on the mover's clock after each move, where the PGN has `%clk`. */
		clocks: text('clocks', { mode: 'json' }).$type<(number | null)[]>(),
		pgn: text('pgn').notNull(),
		/** The side it's viewed from, when chosen; otherwise worked out from who played. */
		side: text('side', { enum: ['white', 'black'] }),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('game_played_at').on(t.playedAt)]
);

export type GameRow = typeof game.$inferSelect;

/** Which databases have which games. */
export const databaseGame = sqliteTable(
	'database_game',
	{
		databaseId: text('database_id')
			.notNull()
			.references(() => database.id, { onDelete: 'cascade' }),
		gameId: text('game_id')
			.notNull()
			.references(() => game.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.databaseId, t.gameId] }),
		index('database_game_game').on(t.gameId)
	]
);

/** App settings, one value per key. */
export const setting = sqliteTable('setting', {
	key: text('key').primaryKey(),
	value: text('value', { mode: 'json' }).notNull()
});

/** An engine's evals of every position in a game; one per game and engine. */
export const analysis = sqliteTable(
	'analysis',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: text('game_id')
			.notNull()
			.references(() => game.id, { onDelete: 'cascade' }),
		engineId: text('engine_id').notNull(),
		engineName: text('engine_name').notNull(),
		depth: integer('depth').notNull(),
		status: text('status', { enum: ['queued', 'running', 'done', 'failed'] }).notNull(),
		error: text('error'),
		/** Asked for by hand, ahead of analyses a database asked for. */
		manual: integer('manual', { mode: 'boolean' }).notNull().default(true),
		/** The database that asked for it, when it wasn't by hand. */
		databaseId: text('database_id').references(() => database.id, { onDelete: 'set null' }),
		/** Each side's accuracy, once done. */
		accuracyWhite: real('accuracy_white'),
		accuracyBlack: real('accuracy_black'),
		/** One per position analysed so far, from the starting position on. */
		evals: text('evals', { mode: 'json' }).$type<PositionEval[]>().notNull().default([]),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [unique().on(t.gameId, t.engineId)]
);

export type AnalysisRow = typeof analysis.$inferSelect;

/**
 * A review of a game: waiting for its analysis, in the inbox until done, then kept.
 * One per game for now.
 */
export const review = sqliteTable(
	'review',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		/** A game can be reviewed again: each review is its own. */
		gameId: text('game_id')
			.notNull()
			.references(() => game.id, { onDelete: 'cascade' }),
		/** The database it was asked for from, for links to the game. */
		databaseId: text('database_id').references(() => database.id, { onDelete: 'set null' }),
		/** The analysis the critical moments come from, and the engine that checks your moves. */
		engineId: text('engine_id').notNull(),
		/** The side you played. */
		side: text('side', { enum: ['white', 'black'] }).notNull(),
		status: text('status', { enum: ['waiting', 'inbox', 'reviewed'] }).notNull(),
		/** Asked for by hand: it stays in the inbox until you review it or pass. */
		manual: integer('manual', { mode: 'boolean' }).notNull().default(false),
		/** Your notes by ply, those written with the engine's analysis on under `<ply>e`: see `notes.ts`. */
		notes: text('notes', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
		/** When it entered the inbox. */
		addedAt: integer('added_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date()),
		reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('review_status').on(t.status, t.addedAt), index('review_game').on(t.gameId)]
);

export type ReviewRow = typeof review.$inferSelect;

/** How a step of a review went. */
export type Outcome = 'solved' | 'hinted' | 'missed';

/** A critical moment in a reviewed game: a mistake of yours, or a chance you missed. */
export const reviewTarget = sqliteTable(
	'review_target',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		reviewId: text('review_id')
			.notNull()
			.references(() => review.id, { onDelete: 'cascade' }),
		/** The ply of your move, from 1. */
		ply: integer('ply').notNull(),
		kind: text('kind', { enum: ['mistake', 'missed'] }).notNull(),
		class: text('class').$type<MoveClass>().notNull(),
		/** How much of your winning chances the move gave away. */
		loss: real('loss').notNull(),
		refutation: text('refutation').$type<Outcome>(),
		better: text('better').$type<Outcome>(),
		cause: text('cause').$type<Cause>(),
		lesson: text('lesson'),
		/** The engine's top lines for the moment, worked out up front; null for older reviews. */
		lines: text('lines', { mode: 'json' }).$type<MomentLines>()
	},
	(t) => [unique().on(t.reviewId, t.ply)]
);

export type TargetRow = typeof reviewTarget.$inferSelect;

/** An app that registered itself to connect over MCP. */
export const mcpClient = sqliteTable('mcp_client', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	redirectUris: text('redirect_uris', { mode: 'json' }).$type<string[]>().notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/** What an app is sent back with once you connect it, to swap for a token. Only its hash is kept. */
export const mcpCode = sqliteTable('mcp_code', {
	hash: text('hash').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => mcpClient.id, { onDelete: 'cascade' }),
	redirectUri: text('redirect_uri').notNull(),
	challenge: text('challenge').notNull(),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
});

/** A connected app's token for `/mcp`; one per app. Only its hash is kept. */
export const mcpToken = sqliteTable('mcp_token', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	clientId: text('client_id')
		.notNull()
		.unique()
		.references(() => mcpClient.id, { onDelete: 'cascade' }),
	hash: text('hash').notNull().unique(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date()),
	lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' })
});
