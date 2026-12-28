import { describe, expect, it } from 'vitest';
import { countNotes, describeNotes, inOrder, isNoteKey, notedAt } from './notes';

const notes = { '10': 'd', '4e': 'c', '4': 'b', '0e': 'a' };

describe('notes', () => {
	it('knows which kinds of note a move has', () => {
		expect(notedAt(notes, 4)).toEqual(['own', 'engine']);
		expect(notedAt(notes, 10)).toEqual(['own']);
		expect(notedAt(notes, 0)).toEqual(['engine']);
		expect(notedAt({ '1': ' ' }, 1)).toEqual([]);
	});

	it('puts them in the order of the game, your own first', () => {
		expect(inOrder(notes)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('counts them, saying which were written with the engine', () => {
		expect(describeNotes(countNotes({}))).toBe('No notes');
		expect(describeNotes(countNotes({ '4': 'x' }))).toBe('1 note');
		expect(describeNotes(countNotes({ '4': 'x', '10': 'y' }))).toBe('2 notes');
		expect(describeNotes(countNotes(notes))).toBe('2 own · 2 with engine');
		expect(describeNotes(countNotes({ '4e': 'x' }))).toBe('1 with engine');
	});

	it('takes only plies as keys', () => {
		expect(['0', '12', '12e'].every(isNoteKey)).toBe(true);
		expect(['', 'e', '4x', '-1', '4ee'].some(isNoteKey)).toBe(false);
	});
});
