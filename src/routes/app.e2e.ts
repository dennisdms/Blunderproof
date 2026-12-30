import { expect, test, type Page } from '@playwright/test';

/** Presses the sidebar's button until it takes: a click before the page has hydrated does nothing. */
async function pressSidebar(page: Page, name: 'Collapse sidebar' | 'Expand sidebar') {
	const button = page.getByRole('button', { name });
	await expect(button).toBeVisible();
	await expect(async () => {
		if (await button.isVisible()) await button.click({ timeout: 1000 });
		await expect(button).toBeHidden({ timeout: 500 });
	}).toPass({ timeout: 15_000 });
}

test('home opens with what to do next', async ({ page }) => {
	await page.goto('/');
	await expect(
		page.getByRole('heading', { name: /^Good (morning|afternoon|evening)$/ })
	).toBeVisible();
	await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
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
	await pressSidebar(page, 'Collapse sidebar');
	await expect(nav.getByText('Settings')).toBeHidden();
	await page.reload();
	await expect(nav.getByText('Settings')).toBeHidden();
	await nav.getByRole('link', { name: 'Settings' }).click();
	await expect(page).toHaveURL('/settings');
	await pressSidebar(page, 'Expand sidebar');
	await expect(nav.getByText('Settings')).toBeVisible();
});

test('on a phone, the bar has five tabs; Tools, Settings and Jobs are under More', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const bar = page.getByRole('navigation', { name: 'Main' });
	await expect(bar.getByRole('link').or(bar.getByRole('button'))).toHaveText([
		/Home/,
		/Inbox/,
		/Decks/,
		/Databases/,
		/More/
	]);
	const databases = bar.getByRole('link', { name: 'Databases' });
	// Databases is in the middle.
	const left = async (name: RegExp) => (await bar.getByRole('link', { name }).boundingBox())!.x;
	expect(await left(/^Inbox/)).toBeLessThan(await left(/^Databases/));
	expect(await left(/^Databases/)).toBeLessThan(await left(/^Decks/));
	await databases.click();
	await expect(page).toHaveURL('/databases');
	await expect(databases).toHaveAttribute('aria-current', 'page');
	const button = bar.getByRole('button', { name: /^More/ });
	const more = page.getByRole('navigation', { name: 'More' });
	await expect(more).toBeHidden();
	await button.click();
	await more.getByRole('link', { name: 'Settings' }).click();
	await expect(page).toHaveURL('/settings');
	await expect(more).toBeHidden();
	await expect(button).toHaveAttribute('aria-current', 'page');
	await button.click();
	await more.getByRole('button', { name: /^Jobs/ }).click();
	await expect(page.getByRole('dialog', { name: 'Jobs' })).toBeVisible();
	await expect(more).toBeHidden();
});

test('it can be installed as an app, without the browser’s bars', async ({ page, request }) => {
	await page.goto('/');
	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	const response = await request.get(new URL(href!, page.url()).href);
	const manifest = (await response.json()) as { icons: { src: string }[] };
	expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/' });
	const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
	const icons = [touch!, ...manifest.icons.map((i) => i.src)];
	for (const src of icons) {
		const res = await request.get(new URL(src, page.url()).href);
		expect(res.headers()['content-type']).toBe('image/png');
	}
});
