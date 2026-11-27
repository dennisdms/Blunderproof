import { describe, expect, it } from 'vitest';
import { openDb } from './open';
import { deck } from './schema';

describe('openDb', () => {
	it('applies migrations to a fresh database', () => {
		const db = openDb(':memory:');
		db.insert(deck).values({ name: 'Black vs 1.e4', color: 'black' }).run();
		expect(db.select().from(deck).all()).toHaveLength(1);
	});
});
