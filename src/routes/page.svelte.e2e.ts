import { expect, test } from '@playwright/test';

test('home page shows a playable board', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('cg-board')).toBeVisible();
	await expect(page.locator('cg-board piece')).toHaveCount(32);
});

test('healthz responds once the app is ready', async ({ request }) => {
	const res = await request.get('/healthz');
	expect(res.status()).toBe(200);
	expect(await res.text()).toBe('ok');
});
