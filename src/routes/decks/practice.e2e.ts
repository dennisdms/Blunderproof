import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';

async function createDeck(page: Page, name: string, pgn: string) {
	await page.goto('/decks/new');
	await page.getByLabel('Deck name').fill(name);
	await page.getByText('Start from PGN').click();
	await page.getByLabel('PGN', { exact: true }).fill(pgn);
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('cg-board')).toBeVisible();
}

/** The two cards in "1. e4 e5 2. Nf3": the start (answer e4) and after 1...e5 (answer Nf3). */
async function answer(page: Page, right: boolean) {
	await expect(page.locator('.verdict')).toHaveCount(0); // a new card: nothing but the board
	const atStart = (await page.locator('.notation .move').count()) === 0;
	const uci = right ? (atStart ? 'e2e4' : 'g1f3') : 'd2d4';
	await click(page, uci.slice(0, 2));
	await click(page, uci.slice(2, 4));
	await expect(page.getByText(right ? /^Correct/ : /isn’t the book move/)).toBeVisible();
	return atStart;
}

/** Moves on after a miss, once the review is saved. */
async function next(page: Page) {
	await expect(page.getByRole('button', { name: 'Next card' })).toBeEnabled();
	await page.keyboard.press('Enter');
}

test('practice due cards: grade, miss, relearn, finish', async ({ page }) => {
	// Repeated runs share one database, so each gets its own deck.
	const name = `Practice Italian ${test.info().repeatEachIndex}`;
	await createDeck(page, name, '1. e4 { King pawn } e5 2. Nf3 *');
	await expect(page.locator('.study').getByText('2 new', { exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Practice', exact: true }).click();
	await expect(page).toHaveURL(/\/practice$/);
	await expect(page.getByText('2 left')).toBeVisible();

	// First card: miss it. The answer stays hidden until asked for, and the card comes back later.
	const missedStart = await answer(page, false);
	await expect(page.getByText(/The book move is/)).toHaveCount(0);
	await page.getByRole('button', { name: 'Show the book move' }).click();
	await expect(page.getByText(/The book move is/)).toBeVisible();
	if (missedStart) {
		await expect(page.locator('.comment')).toHaveCount(0);
		await page.getByRole('tab', { name: 'Notes' }).click();
		await expect(page.locator('.comment')).toContainText('King pawn');
		await page.getByRole('tab', { name: 'Moves' }).click();
	} else await expect(page.locator('.notation .moves')).toContainText(/1\.\s*e4\s*e5\s*2\./);
	await next(page);

	// Keep answering correctly with Good until every card has graduated.
	for (let i = 0; i < 8; i++) {
		if (await page.getByText('Practice finished').isVisible()) break;
		await answer(page, true);
		await expect(page.getByRole('button', { name: /Good/ })).toContainText(/\d+ (min|h|d)/);
		await page.keyboard.press('3');
		await expect(page.locator('.verdict')).toHaveCount(0);
	}
	await expect(page.getByText('Practice finished')).toBeVisible();

	await page.goto('/decks');
	const card = page.getByRole('link', { name });
	await expect(card).toContainText('Done');
	await card.click();
	await expect(page.getByText('2 of 2 learned')).toBeVisible();
	await expect(page.getByText(/Nothing due, next in \d+ d/)).toBeVisible();

	// Home counts the day.
	await page.goto('/');
	const streak = page.getByRole('region', { name: 'Streak' });
	await expect(streak).toContainText('1 day in a row');
	await expect(streak).toContainText(/\d+ moves this week/);
});

test('pass on practicing a deck: it leaves the Inbox, but can still be practiced', async ({
	page
}) => {
	const name = `Pass Italian ${test.info().repeatEachIndex}`;
	await createDeck(page, name, '1. e4 e5 2. Nf3 *');
	await page.goto('/inbox');
	const item = page.getByRole('listitem').filter({ hasText: name });
	await item.getByRole('button', { name: /^Pass/ }).click();
	await expect(item).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Inbox', level: 1 })).toBeVisible();
	await expect(item).toHaveCount(0);

	await page.goto('/decks');
	await page.getByRole('link', { name }).first().click();
	await expect(page.locator('.study').getByText('2 new', { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Practice', exact: true })).toBeVisible();
});
