import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Path to the SQLite database file. Defaults to data/blunderproof.db.',
		schema: (value) => value || 'data/blunderproof.db'
	}
});
