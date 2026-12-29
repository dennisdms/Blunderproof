import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoteKeeper } from './note-keeper';
import type { Notes } from './notes';

/** A keeper whose saves are answered by hand, oldest first. */
function setup(saved: Notes = {}, stored: string | null = null) {
	const notes: Notes = { ...saved };
	const sent: Notes[] = [];
	const answers: ((ok: boolean) => void)[] = [];
	let draft = stored;
	const failing: boolean[] = [];
	const keeper = new NoteKeeper({
		saved,
		current: () => notes,
		send: (n) => {
			sent.push(n);
			return new Promise((resolve) => answers.push(resolve));
		},
		draft: { read: () => draft, write: (text) => (draft = text ?? null) },
		onfailing: (f) => failing.push(f)
	});
	return {
		keeper,
		sent,
		failing,
		draft: () => draft,
		write(ply: number, text: string) {
			notes[ply] = text;
			keeper.changed();
		},
		async answer(ok: boolean) {
			answers.shift()!(ok);
			await vi.advanceTimersByTimeAsync(0);
		}
	};
}

describe('NoteKeeper', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('saves a moment after the last edit', async () => {
		const t = setup();
		t.write(1, 'a');
		await vi.advanceTimersByTimeAsync(400);
		t.write(1, 'ab');
		await vi.advanceTimersByTimeAsync(400);
		expect(t.sent).toEqual([]);
		await vi.advanceTimersByTimeAsync(100);
		expect(t.sent).toEqual([{ 1: 'ab' }]);
		await t.answer(true);
		expect(t.draft()).toBeNull();
	});

	it('waits for a save under way, and tries again if it failed', async () => {
		const t = setup();
		t.write(1, 'a');
		await vi.advanceTimersByTimeAsync(500);
		const saved = t.keeper.save();
		expect(t.sent).toHaveLength(1);
		await t.answer(false);
		expect(t.sent).toHaveLength(2);
		await t.answer(false);
		expect(await saved).toBe(false);
	});

	it('retries a failed save by itself', async () => {
		const t = setup();
		t.write(1, 'a');
		await vi.advanceTimersByTimeAsync(500);
		await t.answer(false);
		await vi.advanceTimersByTimeAsync(5000);
		expect(t.sent).toHaveLength(2);
		await t.answer(true);
		expect(t.failing).toEqual([true, false]);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(t.sent).toHaveLength(2);
	});

	it('sends at once when leaving, and keeps what fails for the next visit', async () => {
		const t = setup({ 2: 'old' });
		t.write(1, 'a');
		void t.keeper.close();
		expect(t.sent).toEqual([{ 1: 'a' }]);
		await t.answer(false);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(t.sent).toHaveLength(1);
		expect(setup({ 2: 'old' }, t.draft()).keeper.restore()).toEqual({ 1: 'a' });
		// Changed elsewhere since, that one stands.
		expect(setup({ 1: 'newer' }, t.draft()).keeper.restore()).toEqual({});
	});

	it('leaves with an edit made during a save', async () => {
		const t = setup();
		t.write(1, 'a');
		await vi.advanceTimersByTimeAsync(500);
		t.keeper.flush(); // under way already
		expect(t.sent).toHaveLength(1);
		t.write(1, 'ab');
		void t.keeper.close();
		expect(t.sent).toEqual([{ 1: 'a' }, { 1: 'ab' }]);
		await t.answer(true);
		await t.answer(true);
		expect(t.draft()).toBeNull();
	});

	it('sends a note that’s back to how it was while a save changes it', async () => {
		const t = setup({ 1: 'a', 2: 'old' });
		t.write(1, 'ab');
		await vi.advanceTimersByTimeAsync(500);
		t.write(1, 'a');
		t.keeper.flush();
		expect(t.sent).toEqual([{ 1: 'ab' }, { 1: 'a' }]);
	});

	it('saves nothing more once discarded, unless resumed', async () => {
		const t = setup();
		t.write(1, 'a');
		await vi.advanceTimersByTimeAsync(500);
		let ready = false;
		void t.keeper.discard().then(() => (ready = true));
		expect(ready).toBe(false);
		await t.answer(true);
		expect(ready).toBe(true);
		t.write(1, 'ab');
		t.keeper.flush();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(t.sent).toHaveLength(1);
		t.keeper.resume();
		await vi.advanceTimersByTimeAsync(500);
		expect(t.sent).toHaveLength(2);
	});

	it('takes notes changed elsewhere, but not over yours', async () => {
		const t = setup({ 1: 'a', 2: 'b' });
		t.write(1, 'mine');
		expect(t.keeper.load({ 1: 'theirs', 2: 'theirs', 3: 'new' })).toEqual({
			2: 'theirs',
			3: 'new'
		});
		t.write(2, 'theirs');
		t.write(3, 'new');
		await vi.advanceTimersByTimeAsync(500);
		expect(t.sent).toEqual([{ 1: 'mine' }]);
		// What the server had during a save may be from before it.
		expect(t.keeper.load({ 1: 'a' })).toEqual({});
	});

	it('ignores a draft it can’t read', () => {
		expect(setup({}, 'not json').keeper.restore()).toEqual({});
	});
});
