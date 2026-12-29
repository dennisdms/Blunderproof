import { eq } from 'drizzle-orm';
import type { Db } from './db/open';
import { setting } from './db/schema';

/** Settings and their defaults. */
const DEFAULTS = {
	/** How deep game analysis searches each position. */
	analysisDepth: 18,
	/** The engine last used to analyse a game. */
	analysisEngine: null as string | null,
	/** Whether boards show their ranks and files along the edges. */
	boardCoordinates: true,
	/** Whether connected apps can use the app over MCP. */
	mcp: false
};

/** The depths analysis can be set to. */
export const DEPTHS = { min: 8, max: 40 };
export const isDepth = (depth: number) =>
	Number.isInteger(depth) && depth >= DEPTHS.min && depth <= DEPTHS.max;

export type Settings = typeof DEFAULTS;

export function getSetting<K extends keyof Settings>(db: Db, key: K): Settings[K] {
	const row = db.select().from(setting).where(eq(setting.key, key)).get();
	return row ? (row.value as Settings[K]) : DEFAULTS[key];
}

export function setSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]) {
	db.insert(setting)
		.values({ key, value })
		.onConflictDoUpdate({ target: setting.key, set: { value } })
		.run();
}
