import { createContext } from 'svelte';
import type { DeckStats } from '#lib/server/cards.js';

/** Lets the open deck tell the list beside it that its numbers changed as you edit it. */
export const [getStatsListener, setStatsListener] =
	createContext<(id: string, stats: DeckStats) => void>();
