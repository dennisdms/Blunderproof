import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default defineConfig({
	webServer: {
		command: 'pnpm build && node build',
		port: 4173,
		env: {
			DATABASE_URL: ':memory:',
			// Each run starts without engines; tests upload the ones in tests/fixtures.
			ENGINES_DIR: mkdtempSync(join(tmpdir(), 'blunderproof-engines-')),
			PORT: '4173',
			ORIGIN: 'http://localhost:4173'
		}
	},
	use: { baseURL: 'http://localhost:4173' },
	testMatch: '**/*.e2e.{ts,js}'
});
