/** The tabs in the panel beside the board. */
export type Tab = 'moves' | 'notes' | 'analysis' | 'review';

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
