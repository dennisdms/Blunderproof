import { expect, test, type Page, type Route } from '@playwright/test';
import { createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

/** Opens a new review of the game where they hang their queen, from its database's list. */
async function openReview(page: Page, fan: string) {
	await install(page, 'Fake Stockfish');
	await createDatabase(page, fan);
	const game = page.getByRole('row', { name: /omega/ });
	await game.getByRole('button', { name: 'Review' }).click();
	const link = game.getByRole('link', { name: 'Review', exact: true });
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(link).toBeVisible({ timeout: 30_000 });
	await link.click();
	await expect(noteBox(page)).toBeVisible();
}
const noteBox = (page: Page) => page.getByRole('textbox', { name: /^Note on/ });
const NOTES = /\/review\/[^/]+\/notes$/;

test('notes survive leaving at once, and saves that fail', async ({ page }) => {
	test.setTimeout(60_000);
	await openReview(page, `E2E-Fan-inbox-keep-${test.info().repeatEachIndex}`);
	const note = noteBox(page);
	const url = page.url();
	const home = page.getByRole('link', { name: 'Home' });

	// Leaving right after typing keeps the note.
	const saved = page.waitForResponse(NOTES);
	await note.fill('Typed and gone.');
	await home.click();
	await saved;
	await page.goto(url);
	await expect(note).toHaveValue('Typed and gone.');

	// While saves fail it says so, and it can't be finished.
	let finished = false;
	await page.route(/\/done$/, (route) => {
		finished = true;
		return route.continue();
	});
	const fail = async (route: Route) => {
		await new Promise((resolve) => setTimeout(resolve, 300));
		await route.fulfill({ status: 500 });
	};
	await page.route(NOTES, fail);
	const failing = page.waitForRequest(NOTES);
	await note.fill('Kept through it all.');
	await failing; // Finish is pressed while a save is under way.
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByRole('alert')).toContainText('wasn’t saved');
	await expect(page.getByRole('button', { name: 'Finish' })).toBeEnabled();
	expect(finished).toBe(false);

	// Even leaving then doesn't lose it: it's there on coming back, and saved once that works.
	await home.click();
	await expect(page).not.toHaveURL(url);
	await page.unroute(NOTES, fail);
	const caughtUp = page.waitForResponse(NOTES);
	await page.goto(url);
	await expect(note).toHaveValue('Kept through it all.');
	await caughtUp;
	await page.evaluate(() => localStorage.clear());
	await page.reload();
	await expect(note).toHaveValue('Kept through it all.');
});

test('deleting a review’s notes: asked by keyboard, and nothing brings them back', async ({
	page
}) => {
	test.setTimeout(60_000);
	await openReview(page, `E2E-Fan-inbox-drop-${test.info().repeatEachIndex}`);
	const note = noteBox(page);
	const url = page.url();
	await note.fill('Never mind.');

	// The question takes the focus, and gives it back.
	const options = page.getByRole('button', { name: 'Review options' });
	const discard = page.getByRole('button', { name: 'Discard review…' });
	const keep = page.getByRole('button', { name: 'Keep reviewing' });
	await options.click();
	await discard.click();
	await expect(page.getByRole('alertdialog')).toBeVisible();
	await expect(keep).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
	await expect(options).toBeFocused();

	// On a phone on its side, all of it still fits.
	await page.setViewportSize({ width: 844, height: 390 });
	await options.click();
	await discard.click();
	await expect(page.getByRole('alertdialog')).toBeInViewport({ ratio: 1 });

	// Nothing can be written while they're being deleted.
	await page.route(/\?\/cancel/, async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 800));
		await route.continue();
	});
	await page.getByRole('button', { name: 'Delete notes' }).click();
	await expect(note).not.toBeEditable();
	await expect(page).toHaveURL(/\/inbox$/);
	await page.goto(url);
	await expect(note).toHaveValue('');
});

test('the notes’ height is remembered, and analysis stays hidden until asked for', async ({
	page
}) => {
	test.setTimeout(60_000);
	await openReview(page, `E2E-Fan-inbox-size-${test.info().repeatEachIndex}`);
	const grip = page.getByRole('separator', { name: 'Resize' });
	const widget = page.locator('.widget');
	// It's as tall with nothing in it as while it's written in, and after.
	const before = (await widget.boundingBox())!.height;
	expect(before).toBeGreaterThan(150);
	await noteBox(page).focus();
	expect((await widget.boundingBox())!.height).toBe(before);
	const saved = page.waitForResponse(NOTES);
	await noteBox(page).fill('Room to write.');
	await saved;
	expect((await widget.boundingBox())!.height).toBe(before);
	await grip.focus();
	await page.keyboard.press('ArrowUp');
	await expect(grip).toHaveAttribute('aria-valuenow', String(before + 16));
	expect(Number(await grip.getAttribute('aria-valuemax'))).toBeGreaterThanOrEqual(before + 16);
	await page.reload();
	await expect(grip).toHaveAttribute('aria-valuenow', String(before + 16));

	// Off, the report has only stand-ins, whatever the game's numbers are.
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await expect(page.getByRole('rowheader', { name: 'Blunder' })).toBeVisible();
	const cells = page.locator('.panel table td');
	await expect(cells).toHaveCount(16);
	await expect(cells.locator('.ghost')).toHaveCount(16);
	await expect(page.getByRole('slider', { name: 'Evaluation graph' })).toHaveCount(0);
	await page.getByRole('switch', { name: 'Analysis' }).click();
	await expect(cells.locator('.ghost')).toHaveCount(0);
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('a review, game or database has a way back in place of the bar', async ({ page }) => {
		test.setTimeout(60_000);
		const fan = `E2E-Fan-inbox-back-${test.info().repeatEachIndex}`;
		await openReview(page, fan);
		const bar = page.getByRole('navigation', { name: 'Main' });
		const back = (name: string) => page.getByRole('link', { name: `Back to ${name}` });
		await expect(bar).toBeHidden();
		// Back is to where it was opened, though a review belongs in the Inbox.
		await back('Database').click();
		await expect(page).toHaveURL(/\/databases\/[^/]+$/);

		await page.goto('/databases');
		await page.getByRole('main').getByRole('link', { name: fan }).click();
		await expect(page).toHaveURL(/\/databases\/[^/]+$/);
		await expect(bar).toBeHidden();
		await page.getByRole('row').getByRole('link', { name: /omega/ }).click();
		await expect(page).toHaveURL(/\/games\//);
		await expect(bar).toBeHidden();
		await back(fan).click();
		await expect(page).toHaveURL(/\/databases\/[^/]+$/);
		await back('Databases').click();
		await expect(page).toHaveURL('/databases');
		await expect(bar).toBeVisible();

		// Opened first, a page has a way back to where it belongs; so does a wide window.
		await page.goto('/databases/new');
		await expect(back('Databases')).toBeVisible();
		await page.setViewportSize({ width: 1280, height: 800 });
		await expect(back('Databases')).toBeVisible();
	});

	test('Enter starts a new line, in a box that grows', async ({ page }) => {
		test.setTimeout(60_000);
		await openReview(page, `E2E-Fan-inbox-touch-${test.info().repeatEachIndex}`);
		const note = noteBox(page);
		const before = (await note.boundingBox())!.height;
		expect(before).toBeGreaterThanOrEqual(44);
		expect(before).toBeLessThan(56); // one line
		await note.fill('One');
		for (const line of ['Two', 'Three', 'Four', 'Five', 'Six']) {
			await note.press('Enter');
			await page.keyboard.type(line);
		}
		await expect(note).toHaveAccessibleName('Note on the game');
		await expect(note).toHaveValue('One\nTwo\nThree\nFour\nFive\nSix');
		expect((await note.boundingBox())!.height).toBeGreaterThan(before);
	});
});
