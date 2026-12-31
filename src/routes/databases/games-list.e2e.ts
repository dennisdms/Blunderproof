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
