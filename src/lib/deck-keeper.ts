/*
 * Saves a deck's edits as you make them, one save at a time. The deck can change elsewhere
 * meanwhile, in another window or by an app connected over MCP: the server then turns the save
 * down, and your edits are made again on the deck as it is now, each found by its line.
 */

import { pathOf, sansAt, type Path, type Tree } from './tree';

/** A change to the move at `path`. */
export type TreeEdit = (tree: Tree, path: Path) => Tree;

/** How a save went: saved as a new version, or turned down for the deck's newer one. */
export type SaveResult = { version: number } | { newer: { tree: Tree; version: number } };

export type SaveStatus = 'saved' | 'saving' | 'error';

interface Options {
	tree: Tree;
	version: number;
	/** Sends the whole tree, changed from `version`; undefined when that fails. */
	send: (tree: Tree, version: number) => Promise<SaveResult | undefined>;
	/** The tree changed other than by `edit`; `dropped` when an edit's line was gone. */
	onchange: (tree: Tree, dropped: boolean) => void;
	onstatus?: (status: SaveStatus) => void;
}

export class DeckKeeper {
	#o: Options;
	#tree: Tree;
	#version: number;
	/** Edits not saved yet, with the line each was made on. */
	#pending: { line: string[]; edit: TreeEdit }[] = [];
	#working = false;

	constructor(options: Options) {
		this.#o = options;
		this.#tree = options.tree;
		this.#version = options.version;
	}

	/** Makes an edit and saves it; the tree with it. */
	edit(path: Path, edit: TreeEdit): Tree {
		this.#pending.push({ line: sansAt(this.#tree, path), edit });
		this.#tree = edit(this.#tree, path);
		void this.#save();
		return this.#tree;
	}

	/** Takes the deck as the server sent it, unless it's older than ours or we have edits to save. */
	load(tree: Tree, version: number): boolean {
		if (this.#pending.length || version < this.#version) return false;
		if (version > this.#version) {
			this.#tree = tree;
			this.#version = version;
			this.#o.onchange(tree, false);
		}
		return true;
	}

	async #save() {
		if (this.#working) return;
		this.#working = true;
		this.#o.onstatus?.('saving');
		while (this.#pending.length) {
			const sent = this.#pending.length;
			const result = await this.#o.send(this.#tree, this.#version);
			if (!result) break;
			if ('newer' in result) this.#redo(result.newer);
			else {
				this.#version = result.version;
				this.#pending.splice(0, sent);
			}
		}
		this.#working = false;
		// What failed goes along with the next edit.
		this.#o.onstatus?.(this.#pending.length ? 'error' : 'saved');
	}

	#redo({ tree, version }: { tree: Tree; version: number }) {
		const before = this.#pending.length;
		this.#pending = this.#pending.filter(({ line, edit }) => {
			const path = pathOf(tree, line);
			if (!path) return false;
			tree = edit(tree, path);
			return true;
		});
		this.#tree = tree;
		this.#version = version;
		this.#o.onchange(tree, this.#pending.length < before);
	}
}
