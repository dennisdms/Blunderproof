import { cpus } from 'node:os';
import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Path to the SQLite database file. Defaults to data/blunderproof.db.',
		schema: (value) => value || 'data/blunderproof.db'
	},
	ENGINE_CATALOG: {
		description: 'A JSON file of engines to offer instead of the built-in list. Used by tests.',
		schema: (value) => value || undefined
	},
	ENGINES_DIR: {
		description:
			'Where engines installed from the Engines page are kept. Defaults to data/engines.',
		schema: (value) => value || 'data/engines'
	},
	ENGINE_THREADS: {
		description: 'Threads each engine uses. Defaults to half the CPU cores.',
		schema: (value) => count('ENGINE_THREADS', value, Math.max(1, Math.floor(cpus().length / 2)))
	},
	ENGINE_HASH: {
		description: 'Hash table size for each engine, in MB. Defaults to 256.',
		schema: (value) => count('ENGINE_HASH', value, 256)
	},
	OPENINGS_DB: {
		description:
			'The chess-openings-db file with the moves played in openings. Defaults to data/openings/openings.sqlite.',
		schema: (value) => value || 'data/openings/openings.sqlite'
	},
	CHESSCOM_API: {
		description: 'Where Chess.com’s public API is. Tests point it at a stand-in.',
		schema: (value) => value || 'https://api.chess.com/pub'
	},
	ENGINE_DEPTH: {
		description: 'How deep engines search each position. Defaults to 24.',
		schema: (value) => count('ENGINE_DEPTH', value, 24)
	}
});

function count(name: string, value: string | undefined, fallback: number): number {
	if (!value) return fallback;
	const n = Number(value);
	if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a whole number above 0.`);
	return n;
}
