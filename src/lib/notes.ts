/*
 * A review's notes, by move. Each move, and the whole game, can have two: your own, written before
 * the engine has a say, and one written with its analysis on. They're kept in one record: your own
 * under the ply (`4`), the engine one under the ply and an `e` (`4e`). Ply 0 is the whole game.
 */

export type Notes = Record<string, string>;
export type NoteKind = 'own' | 'engine';

export const noteKey = (ply: number, kind: NoteKind) => (kind === 'own' ? `${ply}` : `${ply}e`);

export const isNoteKey = (key: string) => /^\d+e?$/.test(key);

export const kindOf = (key: string): NoteKind => (key.endsWith('e') ? 'engine' : 'own');

/** The kinds of note a ply has, your own first. */
export const notedAt = (notes: Notes, ply: number): NoteKind[] =>
	(['own', 'engine'] as const).filter((kind) => notes[noteKey(ply, kind)]?.trim());

/** The notes in the order of the game, a move's own before its engine one. */
export const inOrder = (notes: Notes): string[] =>
	Object.entries(notes)
		.sort(([a], [b]) => parseInt(a) - parseInt(b) || a.length - b.length)
		.map(([, note]) => note);

/** How many notes there are, and how many of those were written with the engine. */
export const countNotes = (notes: Notes) => {
	const keys = Object.keys(notes);
	return { notes: keys.length, engineNotes: keys.filter((k) => kindOf(k) === 'engine').length };
};

/** The counts in a few words: `4 notes`, or `3 own · 1 with engine`. */
export function describeNotes({ notes, engineNotes }: ReturnType<typeof countNotes>): string {
	if (notes === 0) return 'No notes';
	if (engineNotes === 0) return `${notes} note${notes === 1 ? '' : 's'}`;
	const own = notes - engineNotes;
	return `${own ? `${own} own · ` : ''}${engineNotes} with engine`;
}
