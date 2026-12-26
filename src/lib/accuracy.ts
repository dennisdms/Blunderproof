export type AccuracyRange = 'latest' | 'week' | 'month' | 'quarter' | 'year' | 'all';

/** What the accuracy on a database's page can cover: the latest games, or those of a time. */
export const ACCURACY_RANGES: { id: AccuracyRange; label: string; days?: number }[] = [
	{ id: 'latest', label: 'Last 30 games' },
	{ id: 'week', label: 'Last 7 days', days: 7 },
	{ id: 'month', label: 'Last 30 days', days: 30 },
	{ id: 'quarter', label: 'Last 90 days', days: 90 },
	{ id: 'year', label: 'Last year', days: 365 },
	{ id: 'all', label: 'All time' }
];

export interface AccuracyPoint {
	/** The game, when it's one. */
	id?: string;
	/** Who it was against, or how many games it averages. */
	label: string;
	from: Date | null;
	to: Date | null;
	accuracy: number;
}

/** The most points a chart shows; more games than this are averaged in groups. */
const MOST = 60;

/** Points for a chart of games, oldest first: one a game, or evenly sized groups of many. */
export function accuracyPoints(
	games: { id: string; opponent: string; playedAt: Date | null; accuracy: number }[]
): AccuracyPoint[] {
	if (games.length <= MOST) {
		return games.map((g) => ({
			id: g.id,
			label: g.opponent,
			from: g.playedAt,
			to: g.playedAt,
			accuracy: g.accuracy
		}));
	}
	const groups = MOST / 2;
	return Array.from({ length: groups }, (_, i) => {
		const group = games.slice(
			Math.floor((i * games.length) / groups),
			Math.floor(((i + 1) * games.length) / groups)
		);
		return {
			label: `${group.length} games`,
			from: group[0].playedAt,
			to: group[group.length - 1].playedAt,
			accuracy: group.reduce((sum, g) => sum + g.accuracy, 0) / group.length
		};
	});
}
