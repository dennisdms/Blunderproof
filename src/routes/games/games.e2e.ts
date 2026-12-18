import { expect, test } from '@playwright/test';

const pgn = (white: string, black: string, date: string, moves: string) =>
	`[White "${white}"]\n[Black "${black}"]\n[Date "${date}"]\n[Result "*"]\n[TimeControl "180+2"]\n\n${moves} *`;

test('import PGN, see your games from your side, explore a game', async ({ page }) => {
	await page.goto('/games?show=all');
	const games = [
		pgn('e2e-me', 'Rival', '2024.05.01', '1. e4 e5 2. Nf3'),
		pgn('Magnus', 'e2e-me', '2024.05.02', '1. d4 Nf6 2. c4 e6'),
		pgn('Hikaru', 'Fabiano', '2024.05.03', '1. e4 c5'),
		'[White "Bad"]\n[Black "Game"]\n\n1. e4 Ke7 *'
	].join('\n\n');
	await page.getByLabel('PGN', { exact: true }).fill(games);
	await page.getByRole('button', { name: 'Import PGN' }).click();
	await expect(page.getByRole('status')).toHaveText('Imported 3 games.');
	await expect(page.getByRole('alert')).toContainText('Game 4 (Bad vs Game): illegal move Ke7');

	// Importing again adds nothing.
	await page.getByLabel('PGN', { exact: true }).fill(games);
	await page.getByRole('button', { name: 'Import PGN' }).click();
	await expect(page.getByRole('status')).toHaveText('Imported 0 games; 3 already here.');

	await page.goto('/settings');
	await page.getByLabel('Site').selectOption('chesscom');
	await page.getByLabel('Username').fill('E2E-ME');
	await page.getByRole('button', { name: 'Add account' }).click();
	await expect(page.getByText('E2E-ME')).toBeVisible();

	await page.goto('/games');
	await expect(page.getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: /Rival/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /Hikaru/ })).toHaveCount(0);

	await page.getByRole('button', { name: 'All' }).click();
	await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: /Hikaru/ })).toBeVisible();
	await page.getByLabel('Filter by player').fill('hika');
	await page.getByLabel('Filter by player').press('Enter');
	await expect(page).toHaveURL(/player=hika/);
	await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: /Hikaru/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /Rival/ })).toHaveCount(0);

	// A game you played as Black opens from Black's side.
	await page.goto('/games?show=mine');
	await page
		.getByRole('row', { name: /Magnus/ })
		.getByRole('link')
		.click();
	await expect(page.getByRole('heading', { name: /Magnus/ })).toBeVisible();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await page.keyboard.press('End');
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'e6');
	await page.keyboard.press('Home');
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'd4');

	// Someone else's game opens from White's side, and the side can be changed.
	await page.goto('/games?show=all&player=Hikaru');
	await page
		.getByRole('row', { name: /Hikaru/ })
		.getByRole('link')
		.click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await page.getByLabel('Seen as').selectOption('black');
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await page.reload();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
});
