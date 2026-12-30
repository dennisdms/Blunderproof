import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';
import { createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

const current = (page: Page) => page.locator('.moves .move.current');
const back = (page: Page) => page.getByRole('button', { name: /^Back to the game/ });
/** Plays a move, and waits for it: the board takes the next one only then. */
async function play(page: Page, from: string, to: string, san: string) {
	await click(page, from);
	await click(page, to);
	await expect(current(page)).toHaveAttribute('data-san', san);
}

test('try your own moves in a game, and go back to it', async ({ page }) => {
	const fan = `E2E-Fan-side-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();
	await expect(page.locator('.moves .move')).toHaveCount(7);

	// The game's own move, played on the board, stays in the game.
	await play(page, 'e2', 'e4', 'e4');
	await expect(page.locator('.moves .move')).toHaveCount(7);
	await expect(back(page)).toHaveCount(0);

	// Others make a side line, and the way back names the move it left from.
	await play(page, 'c7', 'c5', 'c5');
	await play(page, 'g1', 'f3', 'Nf3');
	await expect(back(page)).toHaveAccessibleName('Back to the game, 1. e4');
	await back(page).click();
	await expect(current(page)).toHaveAttribute('data-san', 'e4');
	await expect(back(page)).toHaveCount(0);
	// Forward goes on in the game, and the side line is kept.
	await page.keyboard.press('ArrowRight');
	await expect(current(page)).toHaveAttribute('data-san', 'e5');
	await expect(page.locator('.variations .move')).toHaveCount(2);

	// Escape goes back too, also to the start.
	await page.keyboard.press('Home');
	await play(page, 'd2', 'd4', 'd4');
	await expect(back(page)).toHaveAccessibleName('Back to the game, Start');
	await page.keyboard.press('Escape');
	await expect(current(page)).toHaveCount(0);
	await expect(back(page)).toHaveCount(0);
});

test('moves after a game’s last one are a side line', async ({ page }) => {
	const fan = `E2E-Fan-after-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /alpha/ }).getByRole('link').click();
	await expect(page.locator('.moves .move')).toHaveCount(2);
	await page.keyboard.press('End');
	await expect(current(page)).toHaveAttribute('data-san', 'e5');
	await play(page, 'g1', 'f3', 'Nf3');
	await expect(page.locator('.variations .move')).toHaveAttribute('data-san', 'Nf3');
	await expect(back(page)).toHaveAccessibleName('Back to the game, 1… e5');
	// The end of the game is still its last move.
	await page.keyboard.press('Home');
	await page.keyboard.press('End');
	await expect(current(page)).toHaveAttribute('data-san', 'e5');
});

test('try moves in a review: the note stays on the game’s move', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-side-review-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();
	await page.getByRole('tab', { name: 'Review' }).click();
	await page.getByRole('button', { name: 'New Review' }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	const done = page.getByRole('list', { name: 'Your reviews' }).getByRole('link');
	await expect(done).toBeVisible({ timeout: 30_000 });
	await done.click();
	// Finished, it opens on its overview; the board is a step further.
	await page.getByRole('link', { name: 'Edit notes' }).click();

	const note = page.getByRole('textbox', { name: /^Note on/ });
	await expect(note).toHaveAccessibleName('Note on the game');
	await page.locator('.moves .move[data-san="e5"]').click();
	await note.fill('Knight first?');
	await play(page, 'g1', 'f3', 'Nf3');
	await expect(back(page)).toHaveAccessibleName('Back to the game, 1… e5');
	await expect(note).toHaveAccessibleName('Note on 1… e5');
	await expect(note).toHaveValue('Knight first?');
	await expect(page.locator('.moves .move.noted')).toHaveCount(1);

	// Straight from the board, though the note was being written in.
	await page.keyboard.press('Escape');
	await expect(current(page)).toHaveAttribute('data-san', 'e5');
	await page.keyboard.press('ArrowRight');
	await expect(note).toHaveAccessibleName('Note on 2. Qh5');
	await expect(back(page)).toHaveCount(0);

	// The note is saved; the side line isn't.
	await page.locator('.moves .move[data-san="e5"]').click();
	await expect(page.locator('.variations .move')).toHaveCount(1);
	await page.waitForTimeout(1500);
	await page.reload();
	await expect(page.locator('.variations')).toHaveCount(0);
	await page.locator('.moves .move[data-san="e5"]').click();
	await expect(note).toHaveValue('Knight first?');
});
