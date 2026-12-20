import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';

export { Rating, State, type Card, type Grade };

/** Shared by the server (to record reviews) and the browser (to preview intervals). */
export const scheduler = fsrs();

export const newCard = (now = new Date()): Card => createEmptyCard(now);

export const grades = [
	{ rating: Rating.Again, label: 'Again' },
	{ rating: Rating.Hard, label: 'Hard' },
	{ rating: Rating.Good, label: 'Good' },
	{ rating: Rating.Easy, label: 'Easy' }
] as const satisfies { rating: Grade; label: string }[];

/** "1 min", "10 min", "3 h", "4 d", "2 mo", "1.5 y" */
export function formatInterval(ms: number): string {
	const min = Math.max(1, Math.round(ms / 60_000));
	if (min < 60) return `${min} min`;
	const h = Math.round(min / 60);
	if (h < 24) return `${h} h`;
	const d = Math.round(h / 24);
	if (d < 31) return `${d} d`;
	if (d < 365) return `${Math.round(d / 30.4)} mo`;
	return `${Math.round((d / 365) * 10) / 10} y`;
}

/** The interval each grade would schedule, e.g. { 1: "1 min", 3: "10 min", ... }. */
export function previewIntervals(card: Card, now = new Date()): Record<Grade, string> {
	const preview = scheduler.repeat(card, now);
	const out = {} as Record<Grade, string>;
	for (const { rating } of grades) {
		out[rating] = formatInterval(preview[rating].card.due.getTime() - now.getTime());
	}
	return out;
}

export function shuffle<T>(items: T[]): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** How long ago `at` was, e.g. "12 min ago" or "just now". */
export const formatAgo = (at: Date, now = new Date()) =>
	now.getTime() - at.getTime() < 60_000
		? 'just now'
		: `${formatInterval(now.getTime() - at.getTime())} ago`;
