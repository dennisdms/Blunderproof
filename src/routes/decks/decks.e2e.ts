import { expect, test, type Page } from '@playwright/test';
import { click, draw } from '../board.helpers';
import { install } from '../engines.helpers';

/** Plays `uci` on the board and waits until it's the selected move (`san`) in the tree. */
async function play(
	page: Page,
	uci: string,
	san: string,
	orientation: 'white' | 'black' = 'white'
) {
	await click(page, uci.slice(0, 2), orientation);
	await click(page, uci.slice(2, 4), orientation);
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', san);
}

const tab = (page: Page, name: 'Moves' | 'Notes') => page.getByRole('tab', { name }).click();
const moves = (page: Page) => page.locator('.moves .move');
const move = (page: Page, san: string) => page.locator(`.moves .move[data-san="${san}"]`);

/** Asserts the move text, in order, as SAN. */
async function expectMoves(page: Page, sans: string[]) {
	await expect
		.poll(() => moves(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-san'))))
		.toEqual(sans);
}

async function createDeck(page: Page, name: string, color: 'White' | 'Black' = 'White') {
	await page.goto('/decks');
	await page.getByRole('link', { name: 'New deck' }).click();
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
	await expectMoves(page, ['e4', 'e5', 'Nf3']);
	await expect(page.getByText('Saved')).toBeVisible();

	await tab(page, 'Notes');
	await page.getByLabel('Comment on Nf3').fill('Develop and hit e5');
	await page.getByLabel('Comment on Nf3').blur();
	await expect(page.getByText('Saved')).toBeVisible();

	await page.reload();
	await expectMoves(page, ['e4', 'e5', 'Nf3']);
	await expect(move(page, 'Nf3')).toHaveClass(/noted/);
	await move(page, 'Nf3').click();
	await tab(page, 'Notes');
	await expect(page.getByLabel('Comment on Nf3')).toHaveValue('Develop and hit e5');

	const href = new URL(page.url()).pathname;
	await page.goto('/decks');
	const card = page.locator(`a[href="${href}"]`);
	await expect(card).toContainText('White');
	await expect(card).toContainText('2 new');
});

test('variations: answer is the main line; promote and delete', async ({ page }) => {
	await createDeck(page, 'Black vs 1.e4', 'Black');
	await play(page, 'e2e4', 'e4', 'black');
	await play(page, 'c7c5', 'c5', 'black');
	await expect(page.locator('.caption')).toHaveText('White to play. Add the replies you expect.');

	await move(page, 'e4').click();
	await expect(page.locator('.caption')).toHaveText('Black to play. Book move: c5.');
	await play(page, 'e7e5', 'e5', 'black');
	await expectMoves(page, ['e4', 'c5', 'e5']);
	await expect(moves(page).nth(2)).toHaveClass(/undrilled/);

	await page.getByRole('button', { name: 'Make main line' }).click();
	await expectMoves(page, ['e4', 'e5', 'c5']);
	await move(page, 'e4').click();
	await expect(page.locator('.caption')).toHaveText('Black to play. Book move: e5.');

	await move(page, 'c5').click();
	await page.getByRole('button', { name: 'Delete from here' }).click();
	await expectMoves(page, ['e4', 'e5']);

	await page.reload();
	await expectMoves(page, ['e4', 'e5']);
});

test('create a deck from PGN, import more, rename and delete', async ({ page }) => {
	await page.goto('/decks/new');
	await page.getByLabel('Deck name').fill('London');
	await page.getByText('Start from PGN').click();
	await page
		.getByLabel('PGN', { exact: true })
		.fill('1. d4 { London } d5 (1... Nf6 2. Bf4) 2. Bf4 *\n\n1. e4 Ke7 2. Qh5 Kf9 *');
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('p', { hasText: 'Created London from 1 game' })).toBeVisible();
	await expect(page.getByText(/Game 2: illegal move/)).toBeVisible();

	await page.getByRole('link', { name: 'London' }).last().click();
	await expectMoves(page, ['d4', 'd5', 'Nf6', 'Bf4', 'Bf4']);
	await move(page, 'd4').click();
	await tab(page, 'Notes');
	await expect(page.getByLabel('Comment on d4')).toHaveValue('London');
	await tab(page, 'Moves');

	await page.getByText('Import PGN into this deck').click();
	await page.getByLabel('PGN to import').fill('1. d4 d5 2. Bf4 c5 3. e3 *');
	await page.getByRole('button', { name: 'Import' }).click();
	await expect(page.getByText('Imported 1 game')).toBeVisible();
	await expectMoves(page, ['d4', 'd5', 'Nf6', 'Bf4', 'Bf4', 'c5', 'e3']);

	await page.getByRole('button', { name: 'Rename' }).click();
	await page.getByLabel('Deck name').fill('London System');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByRole('heading', { name: 'London System' })).toBeVisible();
	await page.goto('/decks');
	await expect(page.getByRole('link', { name: 'London System' })).toBeVisible();

	await page.getByRole('link', { name: 'London System' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await page.getByRole('button', { name: 'Delete deck permanently' }).click();
	await expect(page).toHaveURL('/decks');
	await expect(page.getByRole('link', { name: 'London System' })).toHaveCount(0);
});

test('all decks are one page: the list stays while the deck beside it changes', async ({
	page
}) => {
	await createDeck(page, 'One page A');
	await play(page, 'e2e4', 'e4');
	const row = (name: string) => page.getByRole('main').getByRole('link', { name });
	// The list follows edits at once.
	await expect(row('One page A')).toContainText('1 new');
	await createDeck(page, 'One page B', 'Black');
	await expect(row('One page B')).toHaveAttribute('aria-current', 'page');

	await row('One page A').click();
	await expect(row('One page A')).toHaveAttribute('aria-current', 'page');
	await expect(row('One page B')).not.toHaveAttribute('aria-current');
	await expect(page.getByRole('heading', { name: 'One page A' })).toBeVisible();
	await expectMoves(page, ['e4']);

	// `/decks` opens on a deck. A phone shows the list, then the deck in its place.
	await page.goto('/decks');
	await expect(page.locator('cg-board')).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.locator('cg-board')).toBeHidden();
	await row('One page A').click();
	await expect(page.locator('cg-board')).toBeVisible();
	await expect(row('One page B')).toBeHidden();
	await page.getByRole('link', { name: 'Decks', exact: true }).click();
	await expect(row('One page B')).toBeVisible();
});

test('a deck loaded before the last edits doesn’t undo them', async ({ page }) => {
	// First by name, so it's the deck `/decks` opens on.
	const name = `0 Preloaded ${test.info().repeatEachIndex}`;
	await createDeck(page, name);
	await page.goto('/decks');
	await expect(page.getByRole('heading', { name })).toBeVisible();
	const row = page.getByRole('main').getByRole('link', { name });
	// Pointing at the link loads the deck ahead of the click.
	const loaded = page.waitForResponse((r) => r.url().includes('__data.json'));
	await row.hover();
	await (await loaded).finished();
	await play(page, 'e2e4', 'e4');
	await expect(page.getByText('Saved')).toBeVisible();
	await row.click();
	await expectMoves(page, ['e4']);
	await play(page, 'e7e5', 'e5');
	await expect(page.getByText('Saved')).toBeVisible();
	await page.reload();
	await expectMoves(page, ['e4', 'e5']);
});

test('a deck open in two windows keeps the moves added in both', async ({ page, context }) => {
	await createDeck(page, `Two windows ${test.info().repeatEachIndex}`);
	await play(page, 'e2e4', 'e4');
	await expect(page.getByText('Saved')).toBeVisible();
	const other = await context.newPage();
	await other.goto(page.url());
	await expectMoves(other, ['e4']);
	await play(other, 'd2d4', 'd4');
	await expect(other.getByText('Saved')).toBeVisible();

	// The first window doesn't know yet, and its next move joins the other's.
	const refused = page.waitForResponse((r) => r.status() === 409);
	await play(page, 'e7e5', 'e5');
	await refused;
	await expect(page.getByText('Saved')).toBeVisible();
	await expect(page.getByRole('button', { name: 'd4' })).toBeVisible();

	// Coming back to a window shows what changed.
	await expect(other.getByRole('button', { name: 'e5' })).toHaveCount(0);
	await other.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(other.getByRole('button', { name: 'e5' })).toBeVisible();
});

test('on a phone, the engine rests while the list hides the board', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	await createDeck(page, 'Hidden board');
	await page.evaluate(() => localStorage.setItem('analysis', 'on'));
	const streams: string[] = [];
	page.on('request', (r) => {
		if (r.url().includes('/analysis?')) streams.push(r.url());
	});
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/decks');
	const row = page.getByRole('main').getByRole('link', { name: 'Hidden board' });
	await expect(row).toBeVisible();
	await page.waitForTimeout(500);
	expect(streams).toEqual([]);
	await row.click();
	await expect(page.locator('cg-board')).toBeVisible();
	await expect.poll(() => streams.length).toBe(1);
});

const shapes = (page: Page, color: string) => page.locator(`svg.cg-shapes [stroke="${color}"]`);
const GREEN = '#1f9e8f';
const RED = '#d6336c';

test('draw arrows and highlight squares on a move; they persist', async ({ page }) => {
	await createDeck(page, 'Shapes');
	await play(page, 'e2e4', 'e4');
	await draw(page, 'g1', 'f3');
	await draw(page, 'f7', 'f7', 'Shift');
	await expect(shapes(page, GREEN)).toHaveCount(1);
	await expect(shapes(page, RED)).toHaveCount(1);
	// A knight's arrow bends like its move: two squares up, then one to the left.
	await expect(shapes(page, GREEN)).toHaveAttribute('d', /^M[^L]+L[^L]+L[^L]+$/);
	// Any other arrow is straight, even to a square no piece could reach in one move.
	await draw(page, 'a2', 'b5');
	await expect(page.locator(`svg.cg-shapes line[stroke="${GREEN}"]`)).toHaveCount(1);
	await draw(page, 'a2', 'b5');
	await expect(page.getByText('Saved')).toBeVisible();

	// A left click to play the next move keeps them on e4; the new move starts empty.
	await play(page, 'e7e5', 'e5');
	await expect(shapes(page, GREEN)).toHaveCount(0);

	await page.reload();
	await move(page, 'e4').click();
	await expect(shapes(page, GREEN)).toHaveCount(1);
	await expect(shapes(page, RED)).toHaveCount(1);

	// Drawing the same arrow again removes it; Clear shapes removes the rest.
	await draw(page, 'g1', 'f3');
	await expect(shapes(page, GREEN)).toHaveCount(0);
	await tab(page, 'Notes');
	await page.getByRole('button', { name: 'Clear shapes' }).click();
	await expect(shapes(page, RED)).toHaveCount(0);
});

test('shapes imported from PGN show after answering a card', async ({ page }) => {
	await page.goto('/decks/new');
	await page.getByLabel('Deck name').fill('Imported shapes');
	await page.getByText('Start from PGN').click();
	await page
		.getByLabel('PGN', { exact: true })
		.fill('1. e4 { [%cal Gg1f3] [%csl Rf7] Aim at f7 } *');
	await page.getByRole('button', { name: 'Create deck' }).click();
	await page.getByRole('link', { name: 'Practice', exact: true }).click();
	await expect(page).toHaveURL(/\/practice$/);
	await expect(page.locator('cg-board')).toBeVisible();
	await expect(shapes(page, GREEN)).toHaveCount(0);
	await click(page, 'e2');
	await click(page, 'e4');
	await expect(page.getByText(/^Correct/)).toBeVisible();
	await expect(shapes(page, GREEN)).toHaveCount(0); // notes and their shapes start hidden
	await tab(page, 'Notes');
	await expect(shapes(page, GREEN)).toHaveCount(1);
	await expect(shapes(page, RED)).toHaveCount(1);
});

test('a jump in the move list quickly plays the moves in between', async ({ page }) => {
	await page.goto('/decks/new');
	await page.getByLabel('Deck name').fill('Jumps');
	await page.getByText('Start from PGN').click();
	await page
		.getByLabel('PGN', { exact: true })
		.fill('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 *');
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(moves(page)).toHaveCount(10);

	// Every position shown from here on, by the squares of its last move.
	await page.evaluate(() => {
		const w = window as unknown as { seen: string[] };
		w.seen = [];
		const look = () => {
			const now = [...document.querySelectorAll<HTMLElement>('cg-board square.last-move')]
				.map((s) => s.style.transform)
				.sort()
				.join();
			if (now !== (w.seen.at(-1) ?? '')) w.seen.push(now);
			requestAnimationFrame(look);
		};
		look();
	});
	const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length);
	await move(page, 'Be7').click();
	await expect(move(page, 'Be7')).toHaveClass(/current/);
	// A slow machine may skip a few.
	await expect.poll(seen).toBeGreaterThan(4);

	// Moving a piece doesn't wait for the jump to end.
	await page.keyboard.press('Home');
	await play(page, 'd2d4', 'd4');
	await expect(page.locator('cg-board piece:not(.ghost)')).toHaveCount(32);
});
