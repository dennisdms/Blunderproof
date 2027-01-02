import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCatalog } from './tests/fixtures/catalog';
import { makeOpenings } from './tests/fixtures/openings';

export default defineConfig({
	webServer: [
		{
			command: 'node tests/fixtures/fake-chesscom 4175',
			port: 4175
		},
		{
			command: 'pnpm build && node build',
			port: 4173,
			env: {
				DATABASE_URL: ':memory:',
				// Each run starts without engines, offering local stand-ins to install.
				ENGINES_DIR: mkdtempSync(join(tmpdir(), 'blunderproof-engines-')),
				ENGINE_CATALOG: makeCatalog(),
				OPENINGS_DB: makeOpenings(),
				CHESSCOM_API: 'http://localhost:4175/pub',
				PORT: '4173',
				ORIGIN: 'http://localhost:4173'
			}
		}
	],
	use: { baseURL: 'http://localhost:4173' },
	testMatch: '**/*.e2e.{ts,js}',
	projects: [
		{ name: 'main', testIgnore: '**/queue.e2e.ts' },
		// Clearing the queue clears everyone's analyses, so the queue's test runs after the rest.
		{ name: 'queue', testMatch: '**/queue.e2e.ts', dependencies: ['main'] }
	]
});
