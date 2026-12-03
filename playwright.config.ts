import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCatalog } from './tests/fixtures/catalog';

export default defineConfig({
	webServer: {
		command: 'pnpm build && node build',
		port: 4173,
		env: {
			DATABASE_URL: ':memory:',
			// Each run starts without engines, offering local stand-ins to install.
			ENGINES_DIR: mkdtempSync(join(tmpdir(), 'blunderproof-engines-')),
			ENGINE_CATALOG: makeCatalog(),
			PORT: '4173',
			ORIGIN: 'http://localhost:4173'
		}
	},
	use: { baseURL: 'http://localhost:4173' },
	testMatch: '**/*.e2e.{ts,js}'
});
