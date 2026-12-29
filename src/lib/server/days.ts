/* Days as the server's timezone has them, which `TZ` sets to yours. */

/** Midnight some days before now. */
export const daysAgo = (now: Date, n: number) =>
	new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);

/** A local day as `YYYY-MM-DD`. */
export const dayOf = (d: Date) =>
	[d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

/** How many of these times fall on each day. */
export function countDays(times: Date[]) {
	const perDay = new Map<string, number>();
	for (const at of times) perDay.set(dayOf(at), (perDay.get(dayOf(at)) ?? 0) + 1);
	return perDay;
}

/** Each day of the last weeks up to today, from a Monday, this week included. */
export function calendarOf(perDay: Map<string, number>, weeks: number, now: Date) {
	const first = (weeks - 1) * 7 + ((now.getDay() + 6) % 7);
	return Array.from({ length: first + 1 }, (_, i) => {
		const day = dayOf(daysAgo(now, first - i));
		return { day, count: perDay.get(day) ?? 0 };
	});
}
