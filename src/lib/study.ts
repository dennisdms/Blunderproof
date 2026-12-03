/** The tabs in the panel beside the board. */
export type Tab = 'moves' | 'notes' | 'analysis';

/** An engine on the server, as the browser picks it. */
export interface EngineRef {
	id: string;
	name: string;
}

/** How many of the engine's best lines are shown. */
export const LINES = 3;
