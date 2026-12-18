import { expect, test } from '@playwright/test';
import { install } from '../engines.helpers';

test('analyse a game on the server with an installed engine', async ({ page }) => {
	await install(page, 'Fake Stockfish');
	const n = test.info().repeatEachIndex;
	await page.goto('/games?show=all');
	await page
		.getByLabel('PGN', { exact: true })
		.fill(
			`[White "Analysed ${n}"]\n[Black "Mated"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`
		);
	await page.getByRole('button', { name: 'Import PGN' }).click();
	await page.goto(`/games?show=all&player=Analysed ${n}`);
	await page.getByRole('row', { name: /Mated/ }).getByRole('link').click();

	await page.getByLabel('Analyse with').selectOption({ label: 'Fake Stockfish' });
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.locator('.accuracy')).toContainText(/White \d+\.\d\s+Black \d+\.\d/);

	// It's kept, and can be run again.
	await page.reload();
	await expect(page.locator('.accuracy')).toBeVisible();
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.locator('.accuracy')).toBeVisible();
});
