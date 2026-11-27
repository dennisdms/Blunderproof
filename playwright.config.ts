import { defineConfig } from '@playwright/test';

export default defineConfig({
	webServer: {
		command: 'pnpm build && node build',
		port: 3000,
		env: { DATABASE_URL: ':memory:' }
	},
	use: { baseURL: 'http://localhost:3000' },
	testMatch: '**/*.e2e.{ts,js}'
});
