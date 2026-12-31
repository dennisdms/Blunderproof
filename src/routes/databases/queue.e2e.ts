import { expect, test, type Page } from '@playwright/test';
import { analysisOn, createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

/** Asks for an analysis of the game against `opponent` in the database at `url`, by hand. */
async function analyse(page: Page, url: string, opponent: string) {
	await page.goto(url);
	await page
		.getByRole('row', { name: new RegExp(opponent) })
		.getByRole('link')
		.click();
	// Turning analysis on analyses the game with the engine picked.
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await page.getByLabel('Engine', { exact: true }).selectOption({ label: 'Slow Stockfish' });
	await analysisOn(page);
	await expect(page.getByRole('status')).toBeVisible();
}

test('the jobs show what the server is analysing; waiting analyses can be removed', async ({
	page
}) => {
	await install(page, 'Slow Stockfish');
	const fan = `E2E-Fan-queue-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { auto: true });
	const url = page.url();
	for (const opponent of ['mated', 'alpha', 'beta']) await analyse(page, url, opponent);

	// The database's page only says so beside each game.
	const accuracy = (opponent: string) =>
		page.getByRole('row', { name: new RegExp(opponent) }).locator('.accuracy');
	await page.goto(url);
	await expect(
		page.getByRole('row', { name: /mated/ }).getByRole('progressbar', { name: 'Analysing' })
	).toHaveAttribute('aria-valuetext', /^Move [1-4] of 4$/);
	await expect(accuracy('beta')).toHaveText('queued');

	// The sidebar's Jobs button counts them on any page, and pops up the list.
	await page.goto('/');
	const button = page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('button', { name: /^Jobs/ });
	await expect(button).toContainText(/\d/);
	const all = page.getByRole('dialog', { name: 'Jobs' });
	await expect(all).toBeHidden();
	await button.click();
	const row = (opponent: string) =>
		all.getByRole('listitem').filter({ hasText: opponent }).filter({ hasText: fan });
	await expect(row('mated')).toContainText(`${fan} · Slow Stockfish · by hand`);
	await expect(row('mated')).toContainText(/Move \d+ of 7/);
	await row('alpha')
		.getByRole('button', { name: /Remove/ })
		.click();
	await expect(row('alpha')).toHaveCount(0);
	await expect(row('beta')).toBeVisible();
	await page.getByRole('button', { name: /Clear \d+ waiting/ }).click();
	await expect(row('beta')).toHaveCount(0);
	await expect(row('mated')).toBeVisible();

	// The one running finishes; the removed ones were never analysed.
	await expect(all).toContainText('Nothing running', { timeout: 20_000 });
	await expect(button).not.toContainText(/\d/);
	// What's coming up is listed too.
	await expect(row('Automatic sync')).toBeVisible();
	await page.goto(url);
	await expect(accuracy('mated')).toHaveText(/^\d+\.\d\s*\d+\.\d$/);
	await expect(accuracy('alpha')).toHaveText('—');
	await expect(accuracy('beta')).toHaveText('—');
});
