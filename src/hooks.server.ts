import type { ServerInit } from '@sveltejs/kit/hooks';
import { db } from '#lib/server/db/index.js';

// Open the database at startup so migrations run before the first request.
export const init: ServerInit = () => {
	db();
};
