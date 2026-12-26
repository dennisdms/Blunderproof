import type { GameResult, TimeClass } from './targets';

/* Narrowing a list of your games by time control and result, kept in the page's address. */

export interface GameFilter {
	timeClass?: TimeClass;
	result?: GameResult;
}

export const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
export const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Drawn' } as const;

/** The filter an address asks for; values it doesn't know are ignored. */
export const filterFrom = (params: URLSearchParams): GameFilter => ({
	timeClass: TIME_CLASSES.find((t) => t === params.get('time')),
	result: (Object.keys(RESULTS) as GameResult[]).find((r) => r === params.get('result'))
});

export const matches = (
	filter: GameFilter,
	g: { timeClass: TimeClass | undefined; result: GameResult | undefined }
) =>
	(!filter.timeClass || g.timeClass === filter.timeClass) &&
	(!filter.result || g.result === filter.result);
