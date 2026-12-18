import { listDatabases } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { source } from '#lib/server/sources/index.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	databases: listDatabases(db()).map((d) => ({ ...d, sourceName: source(d.source).name }))
});
