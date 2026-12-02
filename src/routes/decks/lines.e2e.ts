import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';

async function createDeck(page: Page, name: string, pgn: string) {
	await page.goto('/decks');
	await page.getByLabel('Deck name').fill(name);
	await page.getByText('Start from PGN').click();
	await page.getByLabel('PGN', { exact: true }).fill(pgn);
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('cg-board')).toBeVisible();
}

/** Plays `uci` once it's your move. */
async function play(page: Page, uci: string) {
	await expect(page.getByText('Your move.')).toBeVisible();
	await click(page, uci.slice(0, 2));
	await click(page, uci.slice(2, 4));
}

const line = (page: Page) => page.locator('.notation .moves');

/** Waits until `san` is the latest move on the board, e.g. the opponent's reply. */
const replied = (page: Page, san: string) =>
	expect(page.locator('.notation .move.current')).toHaveAttribute('data-san', san);

test('play through lines, returning to the branch, and go over misses', async ({ page }) => {
	// Repeated runs share one database, so each gets its own deck.
	const name = `Lines Trompowsky ${test.info().repeatEachIndex}`;
	await createDeck(page, name, '1. d4 Nf6 (1... d5 2. Bf4) 2. Bg5 { Trompowsky } Ne4 3. Bf4 *');
	await page.getByRole('link', { name: 'Play through lines' }).click();
	await expect(page.getByText('Line 1 of 2')).toBeVisible();
	await expect(page.locator('.notation .move')).toHaveCount(0); // nothing is listed before it's played

	await play(page, 'd2d4');
	await replied(page, 'Nf6');
	await play(page, 'c1g5');
	await replied(page, 'Ne4');
	await expect(page.locator('.comment')).toHaveCount(0); // notes start hidden

	// Step back to 2.Bg5 to read its note, then return to play.
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(page.getByText(/Looking back at ♗g5/)).toBeVisible();
	await page.getByRole('tab', { name: 'Notes' }).click();
	await expect(page.locator('.comment')).toContainText('Trompowsky');
	await page.getByRole('tab', { name: 'Moves' }).click();
	await page.getByRole('button', { name: 'Forward', exact: true }).click();
	await expect(page.getByText('Your move.')).toBeVisible();

	// Miss: the book move stays hidden until asked for, and must be played to continue.
	await play(page, 'g5h4');
	await expect(page.getByText(/♗h4 isn’t the book move/)).toBeVisible();
	await expect(page.getByText(/The book move is/)).toHaveCount(0);
	await page.getByRole('button', { name: 'Show the book move' }).click();
	await expect(page.getByText(/The book move is ♗f4/)).toBeVisible();
	await click(page, 'g5');
	await click(page, 'f4');
	await expect(page.getByText('End of the line.')).toBeVisible();
	await page.keyboard.press('Enter');

	// The next line starts where it branches (after 1.d4), not from the start.
	await expect(page.getByText('Line 2 of 2')).toBeVisible();
	await expect(page.getByText('Back to where the lines branch.')).toBeVisible();
	await replied(page, 'd5');
	// The finished line stays in the list; the new reply is a branch beside it.
	await expect(page.locator('.notation .variation')).toContainText(/d5/);
	await expect(line(page)).toContainText(/e4/);
	await play(page, 'c1f4');
	await expect(page.getByText('End of the line.')).toBeVisible();
	await page.getByRole('button', { name: 'Next line' }).click();

	// The missed line comes back from the branch before the miss.
	await expect(page.getByText('Going over a miss again')).toBeVisible();
	await replied(page, 'Nf6');
	await play(page, 'c1g5');
	await replied(page, 'Ne4');
	await play(page, 'g5f4');
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByText('Played 2 lines with 1 miss:')).toBeVisible();
	await expect(page.locator('.misses')).toContainText('You played');

	await page.goto('/decks');
	const cells = page.getByRole('row', { name }).getByRole('cell');
	await expect(cells.nth(3)).toHaveText('0'); // every card was reviewed
});

test('practice only the lines below a position', async ({ page }) => {
	await createDeck(page, 'Lines from here', '1. d4 Nf6 (1... d5 2. Bf4 e6 3. e3) 2. Bg5 *');
	await page.locator('.moves .move[data-san="d5"]').click();
	await page.getByRole('link', { name: 'Practice from here' }).click();
	await expect(page.getByText('Line 1 of 1')).toBeVisible();
	await play(page, 'c1f4');
	await replied(page, 'e6');
	await play(page, 'e2e3');
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByText('Played 1 line with no misses.')).toBeVisible();
});
