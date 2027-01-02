import { error } from '@sveltejs/kit';
import { STATS_RANGES } from '#lib/accuracy.js';
import { tacticsOver } from '#lib/server/database-tactics.js';
import { getDatabase } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { speedsOf } from '#lib/server/games.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'Database not found');
	const range = STATS_RANGES.find((r) => r.id === url.searchParams.get('range'))?.id ?? 'all';
	const speeds = speedsOf(db(), database.id);
	const time = speeds.find((s) => s.speed === url.searchParams.get('time'));
	return {
		database: {
			id: database.id,
			name: database.name,
			username: database.username,
			mine: database.mine
		},
		speeds: speeds.map((s) => s.speed),
		time: time?.speed,
		range,
		tactics: tacticsOver(db(), database.id, database.username, range, time?.controls)
	};
};
