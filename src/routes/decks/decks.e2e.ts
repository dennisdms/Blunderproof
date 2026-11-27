import { expect, test, type Page } from '@playwright/test';

/** Clicks a square on a board shown from `orientation`'s side. */
async function click(page: Page, square: string, orientation: 'white' | 'black' = 'white') {
	const box = (await page.locator('cg-board').boundingBox())!;
	const file = square.charCodeAt(0) - 97;
	const rank = Number(square[1]) - 1;
	const col = orientation === 'white' ? file : 7 - file;
	const row = orientation === 'white' ? 7 - rank : rank;
	const size = box.width / 8;
	await page.mouse.click(box.x + (col + 0.5) * size, box.y + (row + 0.5) * size);
}

/** Plays `uci` on the board and waits until it's the selected move (`san`) in the tree. */
async function play(
	page: Page,
	uci: string,
	san: string,
	orientation: 'white' | 'black' = 'white'
) {
	await click(page, uci.slice(0, 2), orientation);
	await click(page, uci.slice(2, 4), orientation);
	await expect(page.locator('.tree .move.current')).toHaveText(san);
}

const moves = (page: Page) => page.locator('.tree .move');

async function createDeck(page: Page, name: string, color: 'White' | 'Black' = 'White') {
	await page.goto('/decks');
	await page.getByLabel('Deck name').fill(name);
	await page.getByLabel(color).check();
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('cg-board')).toBeVisible();
	await expect(page.getByText('No moves yet')).toBeVisible();
}

test('build a deck by playing moves; it persists', async ({ page }) => {
	await createDeck(page, 'Italian');
	await play(page, 'e2e4', 'e4');
	await play(page, 'e7e5', 'e5');
	await play(page, 'g1f3', 'Nf3');
	await expect(moves(page)).toHaveText(['e4', 'e5', 'Nf3']);
	await expect(page.getByText('Saved')).toBeVisible();

	await page.getByPlaceholder('Comment on Nf3').fill('Develop and hit e5');
	await page.getByPlaceholder('Comment on Nf3').blur();
	await expect(page.getByText('Saved')).toBeVisible();

	await page.reload();
	await expect(moves(page)).toHaveText(['e4', 'e5', 'Nf3']);
	await expect(page.locator('.tree .comment')).toHaveText('Develop and hit e5');

	await page.goto('/decks');
	const row = page.getByRole('row', { name: /Italian/ });
	await expect(row.getByRole('cell').nth(1)).toHaveText('white');
	await expect(row.getByRole('cell').nth(2)).toHaveText('2');
});

test('variations: answer is the main line; promote and delete', async ({ page }) => {
	await createDeck(page, 'Black vs 1.e4', 'Black');
	await play(page, 'e2e4', 'e4', 'black');
	await play(page, 'c7c5', 'c5', 'black');
	await expect(page.getByText('Opponent to move')).toBeVisible();

	await moves(page).filter({ hasText: 'e4' }).click();
	await expect(page.getByText('Your move here: c5')).toBeVisible();
	await play(page, 'e7e5', 'e5', 'black');
	await expect(moves(page)).toHaveText(['e4', 'c5', 'e5']);
	await expect(moves(page).nth(2)).toHaveClass(/variation/);

	await page.getByRole('button', { name: 'Make main line' }).click();
	await expect(moves(page)).toHaveText(['e4', 'e5', 'c5']);
	await moves(page).filter({ hasText: 'e4' }).click();
	await expect(page.getByText('Your move here: e5')).toBeVisible();

	await moves(page).filter({ hasText: 'c5' }).click();
	await page.getByRole('button', { name: 'Delete from here' }).click();
	await expect(moves(page)).toHaveText(['e4', 'e5']);

	await page.reload();
	await expect(moves(page)).toHaveText(['e4', 'e5']);
});

test('create a deck from PGN, import more, rename and delete', async ({ page }) => {
	await page.goto('/decks');
	await page.getByLabel('Deck name').fill('London');
	await page.getByText('Start from PGN').click();
	await page
		.getByPlaceholder('Paste PGN with variations')
		.fill('1. d4 { London } d5 (1... Nf6 2. Bf4) 2. Bf4 *\n\n1. e4 Ke7 2. Qh5 Kf9 *');
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('p', { hasText: 'Created London from 1 game' })).toBeVisible();
	await expect(page.getByText(/Game 2: illegal move/)).toBeVisible();

	await page.getByRole('link', { name: 'London' }).last().click();
	await expect(moves(page)).toHaveText(['d4', 'd5', 'Nf6', 'Bf4', 'Bf4']);
	await expect(page.locator('.tree .comment')).toHaveText('London');

	await page.getByText('Import PGN into this deck').click();
	await page.getByPlaceholder('Paste PGN', { exact: true }).fill('1. d4 d5 2. Bf4 c5 3. e3 *');
	await page.getByRole('button', { name: 'Import' }).click();
	await expect(page.getByText('Imported 1 game')).toBeVisible();
	await expect(moves(page)).toHaveText(['d4', 'd5', 'Nf6', 'Bf4', 'Bf4', 'c5', 'e3']);

	await page.getByLabel('Deck name').fill('London System');
	await page.getByRole('button', { name: 'Rename' }).click();
	await page.goto('/decks');
	await expect(page.getByRole('link', { name: 'London System' })).toBeVisible();

	await page.getByRole('link', { name: 'London System' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await page.getByRole('button', { name: 'Delete deck permanently' }).click();
	await expect(page).toHaveURL('/decks');
	await expect(page.getByRole('link', { name: 'London System' })).toHaveCount(0);
});
