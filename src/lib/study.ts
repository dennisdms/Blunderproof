/** The tabs in the panel beside the board. */
export type Tab = 'moves' | 'notes' | 'analysis';

/** What the browser needs to run an engine you added. */
export interface EngineRef {
	id: string;
	name: string;
	entry: string;
}

export const engineUrl = (e: EngineRef) => `/engines/${e.id}/${e.entry}`;
