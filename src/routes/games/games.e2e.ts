import { expect, test } from '@playwright/test';

const pgn = (white: string, black: string, date: string, moves: string) =>
	`[White "${white}"]\n[Black "${black}"]\n[Date "${date}"]\n[Result "*"]\n[TimeControl "180+2"]\n\n${moves} *`;

test('import PGN, see your games from your side, explore a game', async ({ page }) => {
	// Repeated runs share the server, so each has its own players.
	const n = test.info().repeatEachIndex;
	const [me, rival, magnus, hikaru, fabiano] = ['Me', 'Rival', 'Magnus', 'Hikaru', 'Fabiano'].map(
		(name) => `${name}${n}x`
	);
	await page.goto('/games?show=all');
	const games = [
		pgn(me, rival, '2024.05.01', '1. e4 e5 2. Nf3'),
		pgn(magnus, me, '2024.05.02', '1. d4 Nf6 2. c4 e6'),
		pgn(hikaru, fabiano, '2024.05.03', '1. e4 c5'),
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
	await page.getByLabel('Username').fill(me.toUpperCase());
	await page.getByRole('button', { name: 'Add account' }).click();
	await expect(page.getByText(me.toUpperCase())).toBeVisible();

	await page.goto('/games');
	await expect(page.getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: new RegExp(rival) })).toBeVisible();
	await expect(page.getByRole('row', { name: new RegExp(hikaru) })).toHaveCount(0);

	await page.getByRole('button', { name: 'All' }).click();
	await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: new RegExp(hikaru) })).toBeVisible();
	await page.getByLabel('Filter by player').fill(hikaru.slice(1).toLowerCase());
	await page.getByLabel('Filter by player').press('Enter');
	await expect(page).toHaveURL(/player=/);
	await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('row', { name: new RegExp(hikaru) })).toBeVisible();
	await expect(page.getByRole('row', { name: new RegExp(rival) })).toHaveCount(0);

	// A game you played as Black opens from Black's side.
	await page.goto('/games?show=mine');
	await page
		.getByRole('row', { name: new RegExp(magnus) })
		.getByRole('link')
		.click();
	await expect(page.getByRole('heading', { name: new RegExp(magnus) })).toBeVisible();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await page.keyboard.press('End');
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'e6');
	await page.keyboard.press('Home');
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'd4');

	// Someone else's game opens from White's side, and the side can be changed.
	await page.goto(`/games?show=all&player=${hikaru}`);
	await page
		.getByRole('row', { name: new RegExp(hikaru) })
		.getByRole('link')
		.click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await page.getByRole('button', { name: 'Flip board' }).click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await page.reload();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
});
