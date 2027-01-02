import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';
import { install, preset } from '../engines.helpers';

// The test server offers local stand-ins (tests/fixtures/catalog.ts) and starts with none installed.
// Repeated runs share it: they install the same Stockfish and Maia, and each has its own to break
// and delete.

async function pick(page: Page, name: string) {
	await page.getByLabel('Engine', { exact: true }).selectOption({ label: name });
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

	// Over a line, its first move is sketched on the board; over a move, a small board by it has the
	// position after it.
	const arrows = page.locator('svg.cg-shapes > g > g');
	await lines.locator('.score').first().hover();
	await expect(arrows).toHaveCount(1);
	const glance = page.locator('.glance');
	await expect(glance).toHaveCount(0);
	const third = lines.locator('.ply').nth(2);
	await third.hover();
	await expect(glance).toBeInViewport({ ratio: 1 });
	const right = async (l: typeof glance) => {
		const box = (await l.boundingBox())!;
		return box.x + box.width;
	};
	expect(await right(glance)).toBeLessThanOrEqual(await right(lines));
	await expect(arrows).toHaveCount(1);
	// 1. e4 e5 2. Nf3: the knight is on one of the two squares highlighted.
	await expect(glance.locator('i')).toHaveCount(2);
	await expect(glance.locator('.knight.white[style*="left: 62.5%; top: 62.5%"]')).toHaveCount(1);
	await lines.locator('.score').first().hover();
	await expect(glance).toHaveCount(0);
	await expect(arrows).toHaveCount(1);

	// It follows the board, and stays on after a reload.
	await click(page, 'd2');
	await click(page, 'd4');
	await expect(lines).toContainText('+1.20'); // −1.20 for Black, to move, is +1.20 from White's side
	// Moving on with the keyboard closes the small board, with the pointer still on the move.
	await page.keyboard.press('ArrowLeft');
	await lines.locator('.ply').first().hover();
	await expect(glance).toBeVisible();
	await page.keyboard.press('ArrowRight');
	await expect(glance).toHaveCount(0);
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

test('with analysis on, a badge on the moved piece says how good the move was', async ({
	page
}) => {
	await install(page, 'Fake Stockfish');
	await newDeck(page);
	await pick(page, 'Fake Stockfish');
	const toggle = page.getByRole('switch', { name: 'Analysis' });
	if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
	await expect(page.getByRole('list', { name: 'Engine lines' })).toContainText('+0.35');

	const badge = page.locator('.badge');
	await expect(badge).toHaveCount(0);
	await click(page, 'e2');
	await click(page, 'e4');
	await expect(badge).toHaveAttribute('aria-label', 'Best');
	// The board takes the next move once it shows the last one.
	const play = async (from: string, to: string, san = to) => {
		await click(page, from);
		await click(page, to);
		await expect(page.locator('.annotate .selected')).toContainText(san);
	};
	await play('e7', 'e5');
	await play('g1', 'f3');
	await play('d8', 'h4');
	await expect(badge).toHaveAttribute('aria-label', 'Blunder');
	await expect(badge).toHaveText('??');
	// It sits by the queen, on h4.
	const board = (await page.locator('cg-board').boundingBox())!;
	const box = (await badge.boundingBox())!;
	expect((box.x - board.x) / board.width).toBeGreaterThan(7 / 8);
	expect((box.y + box.height / 2 - board.y) / board.height).toBeCloseTo(4 / 8, 1);

	// Off, it goes; back on, the move is judged though the engine never saw the position before it.
	await toggle.click();
	await expect(badge).toHaveCount(0);
	await toggle.click();
	await expect(badge).toHaveAttribute('aria-label', 'Blunder');

	// Castling puts it by the king, on g1.
	await page.keyboard.press('ArrowLeft');
	await expect(page.locator('.annotate .selected')).toContainText('f3');
	await play('b8', 'c6');
	await play('f1', 'c4');
	await play('g8', 'f6');
	await play('e1', 'g1', 'O-O');
	await expect
		.poll(async () => {
			const b = await badge.boundingBox();
			return b && Math.round(((b.x + b.width / 2 - board.x) / board.width) * 8);
		})
		.toBe(7);
	await expect
		.poll(async () => {
			const b = await badge.boundingBox();
			return b && Math.round(((b.y + b.height / 2 - board.y) / board.height) * 8);
		})
		.toBe(7);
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
	// On a phone the likely moves are right under the board too.
	await page.setViewportSize({ width: 393, height: 793 });
	const under = page.getByRole('group', { name: 'Likely moves here' });
	await expect(under).toHaveText(/^\s*e4\s*63%\s*d4\s*20%\s*$/);
	await expect(under).toBeInViewport();
});

test('delete an engine', async ({ page }) => {
	const name = `Spare ${test.info().repeatEachIndex}`;
	await install(page, name);
	const row = preset(page, name);
	await row.getByRole('button', { name: 'Delete', exact: true }).click();
	await row.getByRole('button', { name: `Delete ${name}` }).click();
	await expect(row.getByRole('button', { name: 'Install' })).toBeVisible();
});
