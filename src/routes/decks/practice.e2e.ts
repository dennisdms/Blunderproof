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

/** The two cards in "1. e4 e5 2. Nf3": the start (answer e4) and after 1...e5 (answer Nf3). */
async function answer(page: Page, right: boolean) {
	await expect(page.getByText('Play the book move on the board.')).toBeVisible();
	const atStart = (await page.locator('.line').count()) === 0;
	const uci = right ? (atStart ? 'e2e4' : 'g1f3') : 'd2d4';
	await click(page, uci.slice(0, 2));
	await click(page, uci.slice(2, 4));
	await expect(page.getByText(right ? /^Correct/ : /^You played/)).toBeVisible();
	return atStart;
}

/** Moves on after a miss, once the review is saved. */
async function next(page: Page) {
	await expect(page.getByRole('button', { name: 'Next card' })).toBeEnabled();
	await page.keyboard.press('Enter');
}

test('practice due cards: grade, miss, relearn, finish', async ({ page }) => {
	await createDeck(page, 'Practice Italian', '1. e4 { King pawn } e5 2. Nf3 *');
	await expect(page.getByText('0 due, 2 new')).toBeVisible();
	await page.getByRole('link', { name: 'Practice', exact: true }).click();
	await expect(page.getByText('2 left')).toBeVisible();

	// First card: miss it. The answer is revealed and it comes back later.
	const missedStart = await answer(page, false);
	await expect(page.getByText(/You played d4\. The book move is/)).toBeVisible();
	if (missedStart) await expect(page.locator('.comment')).toHaveText('King pawn');
	else await expect(page.locator('.line')).toContainText(/1\.\s*e4\s*e5\s*2\./);
	await next(page);

	// Keep answering correctly with Good until every card has graduated.
	for (let i = 0; i < 8; i++) {
		if (await page.getByText('Practice finished').isVisible()) break;
		await answer(page, true);
		await expect(page.getByRole('button', { name: /Good/ })).toContainText(/\d+ (min|h|d)/);
		await page.keyboard.press('3');
		await expect(
			page.getByText('Play the book move on the board.').or(page.getByText('Practice finished'))
		).toBeVisible();
	}
	await expect(page.getByText('Practice finished')).toBeVisible();

	await page.goto('/decks');
	const cells = page.getByRole('row', { name: /Practice Italian/ }).getByRole('cell');
	await expect(cells.nth(2)).toHaveText('0'); // due
	await expect(cells.nth(3)).toHaveText('0'); // unseen
	await expect(cells.nth(4)).toHaveText('2'); // learned
	await expect(cells.nth(5)).toHaveText(/^In \d+ d$/);
});

test('run through every position regardless of due dates', async ({ page }) => {
	await createDeck(page, 'Run-through Ruy', '1. e4 e5 2. Nf3 *');
	await page.getByRole('link', { name: /Run through all 2 positions/ }).click();
	await expect(page.getByText('2 left')).toBeVisible();
	await answer(page, true);
	await expect(page.getByRole('button', { name: /Good/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Next card' }).click();
	await answer(page, false);
	await next(page);
	await expect(page.getByText('Run-through finished: 1 of 2 answered correctly.')).toBeVisible();
});
