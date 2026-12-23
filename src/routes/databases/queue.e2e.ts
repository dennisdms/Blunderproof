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
	await analysisOn(page);
	await page.getByLabel('Analyse with').selectOption({ label: 'Slow Stockfish' });
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.getByRole('status')).toBeVisible();
}

test('the queue shows what the server is analysing; waiting analyses can be removed', async ({
	page
}) => {
	await install(page, 'Slow Stockfish');
	const fan = `E2E-Fan-queue-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { auto: true });
	const url = page.url();
	for (const opponent of ['mated', 'alpha', 'beta']) await analyse(page, url, opponent);

	// The database's page only says so beside each game.
	const accuracy = (opponent: string) =>
		page
			.getByRole('row', { name: new RegExp(opponent) })
			.getByRole('cell')
			.last();
	await page.goto(url);
	await expect(accuracy('mated')).toHaveText('analysing…');
	await expect(accuracy('beta')).toHaveText('queued');

	// The overview pops up the whole queue when asked, and the Databases icon counts it.
	await page.goto('/databases');
	await expect(
		page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Databases/ })
	).toContainText(/\d/);
	const all = page.getByRole('dialog', { name: 'Queue' });
	await expect(all).toBeHidden();
	await page.getByRole('button', { name: /^Queue/ }).click();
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
	await page.goto(url);
	await expect(accuracy('mated')).toHaveText(/^\d+\.\d · \d+\.\d$/);
	await expect(accuracy('alpha')).toHaveText('—');
	await expect(accuracy('beta')).toHaveText('—');
});
