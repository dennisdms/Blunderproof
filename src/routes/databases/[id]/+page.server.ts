import { error, redirect } from '@sveltejs/kit';
import { deleteDatabase, getDatabase } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { listGames, PAGE_SIZE } from '#lib/server/games.js';
import { source } from '#lib/server/sources/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'Database not found');
	const opponent = url.searchParams.get('opponent')?.trim() ?? '';
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const { games, total } = listGames(db(), database.id, database.username, { opponent, page });
	return {
		database: { ...database, sourceName: source(database.source).name },
		games,
		total,
		page,
		pages: Math.ceil(total / PAGE_SIZE),
		opponent
	};
};

export const actions: Actions = {
	delete: ({ params }) => {
		deleteDatabase(db(), params.id);
		redirect(303, '/databases');
	}
};
