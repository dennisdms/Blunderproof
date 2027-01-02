import { devices, expect, test, type Page } from '@playwright/test';
import { click } from './board.helpers';
import { createDatabase } from './databases.helpers';

const back = (page: Page) => page.locator('a.back');
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
/** Loads a page and waits until its links are the app's own. */
const open = (page: Page, url: string) => page.goto(url, { waitUntil: 'networkidle' });

async function createDeck(page: Page, name: string) {
	await page.getByRole('link', { name: 'New deck' }).click();
	await page.getByLabel('Deck name').fill(name);
	await page.getByRole('button', { name: /create/i }).click();
	await expect(page.getByRole('heading', { name })).toBeVisible();
}

for (const [device, viewport] of [
	['a desktop', { width: 1280, height: 800 }],
	['a phone', devices['iPhone 14 Pro'].viewport]
] as const) {
	test.describe(`on ${device}`, () => {
		test.use({ viewport });
		const fan = (name: string) =>
			`E2E-Fan-many-${name}-${device.split(' ')[1]}-${test.info().repeatEachIndex}`;

		test('back is to the list where you left it, then out of the database', async ({ page }) => {
			await open(page, '/');
			await createDatabase(page, fan('back'));
			await open(page, '/databases');
			await page
				.getByRole('main')
				.getByRole('link', { name: fan('back') })
				.click();
			const rows = page.locator('tr[id^="game-"]');
			await expect(rows).toHaveCount(25);
			// Narrowed, then with older games loaded, and scrolled to one that's not at an edge.
			await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
			await expect(rows).toHaveCount(50);
			// All of them, so none are still on their way when they're counted.
			await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
			await expect(rows).toHaveCount(64);
			await rows.nth(30).scrollIntoViewIfNeeded();
			await page.mouse.wheel(0, 137);
			await page.waitForTimeout(300);
			const at = await scrolled(page);
			expect(at).toBeGreaterThan(500);
			const shown = await rows.count();

			await rows.nth(31).getByRole('link').first().click();
			await expect(page).toHaveURL(/\/games\//);
			await expect(back(page)).toHaveAccessibleName(`Back to ${fan('back')}`);
			// It knows the way after a reload too.
			await page.reload({ waitUntil: 'networkidle' });
			const last = page.getByRole('button', { name: 'Last move' });
			await last.click();
			await expect(last).toBeDisabled();
			await back(page).click();
			await expect(rows).toHaveCount(shown);
			await expect.poll(() => scrolled(page)).toBe(at);
			// The game is at the move you left, too.
			await page.goForward();
			await expect(last).toBeDisabled();
			await back(page).click();
			await expect.poll(() => scrolled(page)).toBe(at);

			// The views of the database aren't steps of their own.
			await page.getByRole('link', { name: 'Reviews', exact: true }).click();
			await expect(page).toHaveURL(/list=reviews/);
			await page.evaluate(() => window.scrollTo(0, 0));
			await page.getByRole('link', { name: 'Stats' }).click();
			await expect(page).toHaveURL(/view=stats/);
			await back(page).click();
			await expect(page).toHaveURL('/databases');
		});

		test('a page opened first leads to the one it belongs under', async ({ page }) => {
			await open(page, '/tools/analysis');
			await back(page).click();
			await expect(page).toHaveURL('/tools');
		});

		test('the analysis board is as you left it', async ({ page }) => {
			await open(page, '/tools');
			await page.getByRole('main').getByRole('link').first().click();
			await expect(page).toHaveURL('/tools/analysis');
			await expect(page.locator('cg-board')).toBeVisible();
			await click(page, 'e2');
			await click(page, 'e4');
			await expect(page.locator('.move[data-san="e4"]')).toBeVisible();
			await page.goBack();
			await expect(page).toHaveURL('/tools');
			await page.goForward();
			await expect(page.locator('.move[data-san="e4"]')).toBeVisible();
		});
	});
}

test('a deck is as you left it, and a form or a deleted deck isn’t gone back to', async ({
	page
}) => {
	const name = `Back ${test.info().repeatEachIndex}`;
	await open(page, '/');
	await page.getByRole('link', { name: 'Decks', exact: true }).click();
	await expect(page).toHaveURL('/decks'); // Home has a link to a new deck too
	await createDeck(page, name);
	// Not to the form it was made with.
	await expect(back(page)).toHaveAccessibleName('Back to Decks');
	const selected = page.locator('.annotate .selected');
	await click(page, 'e2');
	await click(page, 'e4');
	// The board takes Black's move once White's is in.
	await expect(selected).toContainText('e4');
	await click(page, 'e7');
	await click(page, 'e5');
	await expect(selected).toContainText('e5');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await page.locator('.move[data-san="e4"]').click();
	await expect(selected).toContainText('e4');

	await page.getByRole('link', { name: 'Play through lines' }).click();
	await expect(page).toHaveURL(/\/lines$/);
	await back(page).click();
	await expect(selected).toContainText('e4');

	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await page.getByRole('button', { name: 'Delete deck permanently' }).click();
	await expect(page).toHaveURL('/decks');
	await expect(page.getByRole('link', { name })).toHaveCount(0);
	await page.goBack();
	await expect(page).toHaveURL('/');
});
