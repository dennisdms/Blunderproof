import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { Tree } from '../../tree';

export const deck = sqliteTable('deck', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	color: text('color', { enum: ['white', 'black'] }).notNull(),
	tree: text('tree', { mode: 'json' }).$type<Tree>().notNull().default({ children: [] }),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type Deck = typeof deck.$inferSelect;
