import { defineConfig } from '@playwright/test';

export default defineConfig({
	webServer: {
		command: 'pnpm build && node build',
		port: 4173,
		env: {
			DATABASE_URL: ':memory:',
			ENGINES_DIR: 'tests/fixtures/engines',
			PORT: '4173',
			ORIGIN: 'http://localhost:4173'
		}
	},
	use: { baseURL: 'http://localhost:4173' },
	testMatch: '**/*.e2e.{ts,js}'
});
