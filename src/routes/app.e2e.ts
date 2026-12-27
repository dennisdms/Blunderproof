import { expect, test } from '@playwright/test';

test('home opens with what to do next', async ({ page }) => {
	await page.goto('/');
	await expect(
		page.getByRole('heading', { name: /^Good (morning|afternoon|evening)$/ })
	).toBeVisible();
	await expect(page.getByRole('region', { name: 'Practice next' })).toBeVisible();
	const home = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' });
	await expect(home).toHaveAttribute('aria-current', 'page');
	await page.goto('/inbox');
	await home.click();
	await expect(page).toHaveURL('/');
});

test.describe('in another timezone than the server', () => {
	// Two zones 12 hours apart: whichever the server is in, one of them is in another part of the day.
	for (const timezoneId of ['Etc/GMT+6', 'Etc/GMT-6']) {
		test.describe(timezoneId, () => {
			test.use({ timezoneId });
			test('home greets you by your own clock', async ({ page }) => {
				await page.goto('/');
				const hour = await page.evaluate(() => new Date().getHours());
				const part =
					hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening';
				await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Good ${part}`);
			});
		});
	}
});

test('healthz responds once the app is ready', async ({ request }) => {
	const res = await request.get('/healthz');
	expect(res.status()).toBe(200);
	expect(await res.text()).toBe('ok');
});

test('the sidebar collapses to icons and stays that way', async ({ page }) => {
	await page.goto('/inbox');
	const nav = page.getByRole('navigation', { name: 'Main' });
	await expect(nav.getByText('Settings')).toBeVisible();
	await page.getByRole('button', { name: 'Collapse sidebar' }).click();
	await expect(nav.getByText('Settings')).toBeHidden();
	await page.reload();
	await expect(nav.getByText('Settings')).toBeHidden();
	await nav.getByRole('link', { name: 'Settings' }).click();
	await expect(page).toHaveURL('/settings');
	await page.getByRole('button', { name: 'Expand sidebar' }).click();
	await expect(nav.getByText('Settings')).toBeVisible();
});

test("the sidebar's edge drags to resize it, and all the way in to collapse it", async ({
	page
}) => {
	await page.goto('/inbox');
	const sidebar = page.getByRole('banner');
	const width = async () => (await sidebar.boundingBox())!.width;
	const drag = async (by: number) => {
		const box = (await page.getByRole('button', { name: /sidebar/ }).boundingBox())!;
		const x = box.x + box.width / 2;
		await page.mouse.move(x, 300);
		await page.mouse.down();
		await page.mouse.move(x + by, 300, { steps: 5 });
		await page.mouse.up();
	};
	expect(await width()).toBe(224);
	await drag(60);
	expect(await width()).toBe(284);
	await page.reload();
	expect(await width()).toBe(284);
	await drag(-220);
	expect(await width()).toBe(60);
	// Clicked open again, it's as wide as before.
	await page.getByRole('button', { name: 'Expand sidebar' }).click();
	expect(await width()).toBe(284);
	await drag(-284);
	await drag(200);
	expect(await width()).toBe(260);
});
