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

	await page.getByRole('link', { name: /^Queue/ }).click();
	await expect(page.getByRole('heading', { name: 'Queue', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Queue/ })).toContainText(/\d/);
	const analyses = page.getByRole('list').filter({ hasText: 'by hand' });
	const row = (opponent: string) => analyses.getByRole('listitem').filter({ hasText: opponent });
	await expect(row('mated')).toContainText(/Move \d+ of 7/);
	await expect(row('mated')).toContainText(`${fan} · Slow Stockfish · by hand`);
	await expect(row('alpha')).toBeVisible();
	await expect(row('beta')).toBeVisible();

	// The database syncs automatically, so it's listed with its next sync.
	await expect(page.getByRole('listitem').filter({ hasText: fan }).first()).toBeVisible();

	await row('alpha')
		.getByRole('button', { name: /Remove/ })
		.click();
	await expect(row('alpha')).toHaveCount(0);
	await page.getByRole('button', { name: /Clear \d+ waiting/ }).click();
	await expect(row('beta')).toHaveCount(0);
	await expect(row('mated')).toBeVisible();

	// The one running finishes; the removed ones were never analysed.
	await expect(page.getByText('Nothing to analyse.')).toBeVisible({ timeout: 20_000 });
	await page.goto(url);
	const accuracy = (opponent: string) =>
		page
			.getByRole('row', { name: new RegExp(opponent) })
			.getByRole('cell')
			.last();
	await expect(accuracy('mated')).toHaveText(/^\d+\.\d$/);
	await expect(accuracy('alpha')).toHaveText('—');
	await expect(accuracy('beta')).toHaveText('—');
});
