import { expect, test } from '@playwright/test';

test('home redirects to decks', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL('/decks');
	await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
});

test('healthz responds once the app is ready', async ({ request }) => {
	const res = await request.get('/healthz');
	expect(res.status()).toBe(200);
	expect(await res.text()).toBe('ok');
});
