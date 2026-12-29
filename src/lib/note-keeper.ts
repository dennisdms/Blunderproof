/*
 * Saves a review's notes as you write them, and sees that none is lost: a save that fails is tried
 * again, and what isn't saved is kept in the browser until it is, for the next visit.
 */

import type { Notes } from './notes';

/** Notes not saved yet, each with what was saved when it was written. */
type Draft = Record<string, { was: string; text: string }>;

interface Options {
	/** What's saved already. */
	saved: Notes;
	/** The notes as they are now. */
	current: () => Notes;
	/** Sends those that changed, `''` for one that's gone, and says whether they were saved. */
	send: (changes: Notes) => Promise<boolean>;
	/** Where the draft is kept, as text; undefined clears it. */
	draft: { read: () => string | null; write: (text: string | undefined) => void };
	/** Told whether the last save failed. */
	onfailing?: (failing: boolean) => void;
}

const SAVE_AFTER_MS = 500;
const RETRY_AFTER_MS = 5000;

export class NoteKeeper {
	#o: Options;
	#saved: Notes;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** The save under way, and what it sends. */
	#sending: { notes: Notes; done: Promise<boolean> } | undefined;
	/** The notes are being thrown away: nothing is saved. */
	#discarded = false;
	/** The page is gone: what's under way finishes, but nothing new starts. */
	#closed = false;

	constructor(options: Options) {
		this.#o = options;
		this.#saved = { ...options.saved };
	}

	/** The notes a last visit couldn't save, but not where they've been changed elsewhere since. */
	restore(): Notes {
		let draft: Draft;
		try {
			draft = (JSON.parse(this.#o.draft.read() ?? '{}') ?? {}) as Draft;
		} catch {
			return {};
		}
		return Object.fromEntries(
			Object.entries(draft)
				.filter(([ply, d]) => d.was === (this.#saved[ply] ?? ''))
				.map(([ply, d]) => [ply, d.text])
		);
	}

	/**
	 * Takes the notes as the server has them now, which may have changed elsewhere: gives those to
	 * show instead of ours. Where you've written since, yours stay; during a save they may be older.
	 */
	load(notes: Notes): Notes {
		if (this.#sending || this.#discarded) return {};
		const mine = new Set(this.#unsaved(this.#saved));
		const changed = Object.keys({ ...this.#saved, ...notes }).filter(
			(p) => !mine.has(p) && (notes[p] ?? '') !== (this.#saved[p] ?? '')
		);
		const news = Object.fromEntries(changed.map((p) => [p, notes[p] ?? '']));
		this.#saved = { ...this.#saved, ...news };
		return news;
	}

	/** A note was edited: it's saved a moment after the last edit. */
	changed() {
		if (this.#discarded) return;
		this.#keepDraft();
		this.#later(SAVE_AFTER_MS);
	}

	/** Saves what isn't yet, after any save under way; whether everything is saved. */
	async save(): Promise<boolean> {
		clearTimeout(this.#timer);
		// One at a time, so an older save can't land on top of a newer one.
		while (this.#sending) await this.#sending.done;
		if (this.#discarded || !this.#unsaved(this.#saved).length) return true;
		return this.#put();
	}

	/** Sends what isn't saved at once, as the page may be about to go. */
	flush() {
		clearTimeout(this.#timer);
		if (this.#discarded || !this.#unsaved(this.#sending?.notes ?? this.#saved).length) return;
		void this.#put();
	}

	/** Leaves the review; whether there was something left to save, and it was. */
	async close(): Promise<boolean> {
		this.flush();
		this.#closed = true;
		return this.#sending ? this.#sending.done : false;
	}

	/** Stops saving, once nothing is under way, so the notes can be deleted for good. */
	async discard() {
		this.#discarded = true;
		clearTimeout(this.#timer);
		while (this.#sending) await this.#sending.done;
	}

	/** The notes were deleted, so the draft goes too. */
	forget() {
		this.#o.draft.write(undefined);
	}

	/** The notes weren't deleted after all. */
	resume() {
		this.#discarded = false;
		if (this.#unsaved(this.#saved).length) this.changed();
	}

	/** The plies whose note differs from `than`. */
	#unsaved(than: Notes): string[] {
		const now = this.#o.current();
		return Object.keys({ ...than, ...now }).filter((p) => (now[p] ?? '') !== (than[p] ?? ''));
	}

	#later(ms: number) {
		clearTimeout(this.#timer);
		if (!this.#closed) this.#timer = setTimeout(() => void this.save(), ms);
	}

	#keepDraft() {
		const now = this.#o.current();
		const draft: Draft = Object.fromEntries(
			this.#unsaved(this.#saved).map((p) => [p, { was: this.#saved[p] ?? '', text: now[p] ?? '' }])
		);
		this.#o.draft.write(Object.keys(draft).length ? JSON.stringify(draft) : undefined);
	}

	#put(): Promise<boolean> {
		const notes = { ...this.#o.current() };
		const before = this.#sending?.done;
		// Only what changed, so notes written elsewhere meanwhile stay. A save under way may have
		// changed what's back to how it was, so what differs from that goes along.
		const changed = [
			...this.#unsaved(this.#saved),
			...(this.#sending ? this.#unsaved(this.#sending.notes) : [])
		];
		const sent = this.#o.send(Object.fromEntries(changed.map((p) => [p, notes[p] ?? ''])));
		const done = (async () => {
			await before;
			const ok = await sent;
			if (this.#sending?.notes === notes) this.#sending = undefined;
			if (ok) this.#saved = notes;
			this.#keepDraft();
			this.#o.onfailing?.(!ok);
			if (!ok && !this.#discarded) this.#later(RETRY_AFTER_MS);
			return ok;
		})();
		this.#sending = { notes, done };
		return done;
	}
}
