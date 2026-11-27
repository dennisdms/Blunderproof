import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const deck = sqliteTable('deck', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	color: text('color', { enum: ['white', 'black'] }).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});
