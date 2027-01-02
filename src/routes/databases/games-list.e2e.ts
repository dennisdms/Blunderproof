import { devices, expect, test } from '@playwright/test';
import { createDatabase } from '../databases.helpers';

test.use({ viewport: devices['iPhone 14 Pro'].viewport });

test('older games load as the list is scrolled, and going back keeps the place', async ({
	page
}) => {
	await createDatabase(page, `E2E-Fan-many-${test.info().repeatEachIndex}`);
	const rows = page.locator('tr[id^="game-"]');
	const end = () => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(rows).toHaveCount(25);

	// A page that doesn't load leaves the ones that did, and can be tried again.
	await page.route(/__data\.json.*pages=2/, (route) => route.abort());
	await end();
	await expect(page.getByText('Couldn’t load older games.')).toBeVisible();
	await expect(rows).toHaveCount(25);
	await page.unroute(/__data\.json.*pages=2/);
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(rows).toHaveCount(50);
	await end();
	await expect(rows).toHaveCount(64);
	await expect(page.getByText(/All 64\s+games/)).toBeVisible();
	// The views stay in view beside the way back, however far down.
	await expect(page.locator('a.back')).toBeInViewport({ ratio: 1 });
	await expect(page.getByRole('link', { name: 'Stats' })).toBeInViewport({ ratio: 1 });

	// And they're equally tall.
	const heights = await Promise.all(
		[page.locator('a.back'), page.getByRole('navigation', { name: 'Views' })].map(
			async (control) => (await control.boundingBox())!.height
		)
	);
	expect(heights).toEqual([44, 44]);

	// Back from a game, by its own button or the browser's, is to its row.
	const row = rows.nth(55);
	await row.getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Game against rival');
	await page.locator('a.back').click();
	await expect(rows).toHaveCount(64);
	await expect(row).toBeInViewport();
	await row.getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Game against rival');
	await page.goBack();
	await expect(rows).toHaveCount(64);
	await expect(row).toBeInViewport();

	// Narrowing them starts over from the first page.
	await page.getByLabel('Time control', { exact: true }).selectOption('Rapid');
	await expect(page).not.toHaveURL(/pages=/);
});

test('older games load when a busy browser reports the scrolling late', async ({ page }) => {
	// That the end is out of view is only said along with it coming into view, as when the browser
	// has no time in between.
	await page.addInitScript(() => {
		const Observer = window.IntersectionObserver;
		window.IntersectionObserver = class extends Observer {
			constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
				let held: IntersectionObserverEntry[] = [];
				super((entries, observer) => {
					held.push(...entries);
					if (!held.at(-1)?.isIntersecting) return;
					callback(held, observer);
					held = [];
				}, options);
			}
		};
	});
	await createDatabase(page, `E2E-Fan-many-late-${test.info().repeatEachIndex}`);
	const rows = page.locator('tr[id^="game-"]');
	await expect(rows).toHaveCount(25);
	await page.waitForTimeout(300); // for it to be seen out of view first
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(rows).toHaveCount(50);
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(rows).toHaveCount(64);
});

test('games are found by opponent and result, kept from one list to the other', async ({
	page
}) => {
	await createDatabase(page, `E2E-Fan-many-find-${test.info().repeatEachIndex}`);
	const rows = page.locator('tr[id^="game-"]');
	const search = page.getByRole('searchbox', { name: 'Search opponents' });
	const result = page.getByRole('combobox', { name: 'Result' });
	await expect(rows).toHaveCount(25);

	// More than a page of them still loads as the list is scrolled.
	await search.fill('RIVAL');
	await search.press('Enter');
	await expect(page).toHaveURL(/q=RIVAL/);
	await expect(rows).toHaveCount(25);
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(rows).toHaveCount(50);
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(rows).toHaveCount(60);
	await expect(page.getByText(/All 60\s+matching\s+games/)).toBeVisible();

	await search.fill('mate');
	await result.selectOption('won');
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('mated');

	// Back from a game, and on the other list, it's still narrowed.
	await rows.getByRole('link').first().click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('mated');
	await page.locator('a.back').click();
	await expect(rows).toHaveCount(1);
	const lists = page.getByRole('navigation', { name: 'Lists' });
	await lists.getByRole('link', { name: 'Reviews' }).click();
	await expect(page.getByText('No reviews match.')).toBeVisible();
	await expect(result).toHaveValue('won');
	await lists.getByRole('link', { name: 'Games' }).click();
	await expect(rows).toHaveCount(1);

	await result.selectOption('lost');
	await expect(page.getByText('No games match.')).toBeVisible();
	await page.getByRole('link', { name: 'Show all games' }).click();
	await expect(rows).toHaveCount(25);
	await expect(search).toHaveValue('');
	await expect(result).toHaveValue('');
});
