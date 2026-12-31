import type { Snippet } from 'svelte';

/**
 * A tab in the panel beside the board. `Study` fills `moves` with the move list and `analysis` with
 * the engine, and a page can add content under those; any other tab is the page's own.
 */
export type StudyTab =
	| { id: 'moves' | 'analysis'; label: string; content?: Snippet }
	| { id: string; label: string; content: Snippet };

/** The id of the open tab. */
export type Tab = string;

/** An engine on the server, as the browser picks it. */
export interface EngineRef {
	id: string;
	name: string;
	/** `search` engines evaluate; `human` ones (Maia) predict the moves people play. */
	kind: 'search' | 'human';
	/** For Maia: the ratings it can play like. */
	ratings?: number[];
}

/** How many of the engine's best lines are shown. */
export const LINES = 5;

/** How many of them the card under a phone's board shows when opened. */
export const CARD_LINES = 3;
