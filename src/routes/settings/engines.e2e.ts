import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';
import { install, preset } from '../engines.helpers';

// The test server offers local stand-ins (tests/fixtures/catalog.ts) and starts with none installed.
// Repeated runs share it: they install the same Stockfish and Maia, and each has its own to break
// and delete.

/** Chooses the engine, when there's more than one to choose from. */
async function pick(page: Page, name: string) {
	const picker = page.getByLabel('Engine');
	if (await picker.count()) await picker.selectOption({ label: name });
	// With one engine there's nothing to pick.
	else await expect(page.getByRole('switch', { name: 'Analysis' })).toBeEnabled();
}

async function newDeck(page: Page) {
	await page.goto('/decks/new');
	await page.getByLabel('Deck name').fill(`Analysed ${test.info().repeatEachIndex}`);
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('cg-board')).toBeVisible();
	await page.getByRole('tab', { name: 'Analysis' }).click();
}

test('engines that are tampered with or don’t run aren’t installed', async ({ page }) => {
	// Engines are in Settings; the old address still leads there.
	await page.goto('/engines');
	await expect(page).toHaveURL(/\/settings#engines$/);
	await page.goto('/decks');
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByRole('heading', { name: 'Engines', level: 2 })).toBeVisible();

	const n = test.info().repeatEachIndex;
	const tampered = preset(page, `Tampered ${n}`);
	await tampered.getByRole('button', { name: 'Install' }).click();
	await expect(tampered.getByRole('alert')).toContainText('doesn’t match the expected file');
	const broken = preset(page, `Broken ${n}`);
	await broken.getByRole('button', { name: 'Install' }).click();
	await expect(broken.getByRole('alert')).toContainText('exit code 3');
	await expect(broken.getByRole('button', { name: 'Install' })).toBeVisible();
});

test('install Stockfish and analyse a deck with it', async ({ page }) => {
	await install(page, 'Fake Stockfish');
	await newDeck(page);

	// Analysis starts off; turning it on shows the eval bar and the engine's line.
	const toggle = page.getByRole('switch', { name: 'Analysis' });
	if ((await toggle.getAttribute('aria-checked')) === 'true') await toggle.click();
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);
	await pick(page, 'Fake Stockfish');
	await expect(page.locator('.lines .ghost')).toHaveCount(5);
	await toggle.click();
	const lines = page.getByRole('list', { name: 'Engine lines' });
	await expect(lines).toContainText('+0.35');
	await expect(lines).toContainText(/1\.\s*e4\s*e5\s*2\.\s*♘f3/);
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
		'aria-valuetext',
		'+0.35'
	);

	// It follows the board, and stays on after a reload.
	await click(page, 'd2');
	await click(page, 'd4');
	await expect(lines).toContainText('+1.20'); // −1.20 for Black, to move, is +1.20 from White's side
	// The lines take the same room before the engine has started as after.
	let start = () => {};
	const held = new Promise<void>((resolve) => (start = resolve));
	await page.route(/\/analysis\?/, async (route) => {
		await held;
		await route.continue();
	});
	await page.reload();
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(lines).toBeVisible();
	// Every line is a blurred stand-in, until its own comes in.
	const ghosts = page.locator('.lines .ghost.loading');
	await expect(ghosts).toHaveCount(5);
	const height = (await lines.boundingBox())!.height;
	start();
	await expect(lines).toContainText('+0.35');
	await expect(ghosts).toHaveCount(4); // the stand-in engine gives one
	expect((await lines.boundingBox())!.height).toBe(height);
});

test('install Maia and see the moves players at a rating are likely to make', async ({ page }) => {
	await install(page, 'Fake Maia');
	await newDeck(page);
	await pick(page, 'Fake Maia');
	const toggle = page.getByRole('switch', { name: 'Analysis' });
	if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();

	const likely = page.getByRole('list', { name: 'Likely moves' });
	const rating = page.getByLabel('Plays like players rated');
	await rating.selectOption('1500');
	await expect(likely.getByRole('listitem')).toHaveText([
		/^e4\s*41%$/,
		/^d4\s*33%$/,
		/^♘f3\s*10%$/
	]);
	await rating.selectOption('1100');
	await expect(likely.getByRole('listitem')).toHaveText([/^e4\s*63%$/, /^d4\s*20%$/]);
	await page.reload();
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await expect(page.getByLabel('Plays like players rated')).toHaveValue('1100');
	// Maia predicts moves rather than judging positions, so there's no eval bar.
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);
});

test('delete an engine', async ({ page }) => {
	const name = `Spare ${test.info().repeatEachIndex}`;
	await install(page, name);
	const row = preset(page, name);
	await row.getByRole('button', { name: 'Delete', exact: true }).click();
	await row.getByRole('button', { name: `Delete ${name}` }).click();
	await expect(row.getByRole('button', { name: 'Install' })).toBeVisible();
});
