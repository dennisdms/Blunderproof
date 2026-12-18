import { expect, test } from '@playwright/test';
import { install } from '../engines.helpers';

test('analyse a game on the server and review it', async ({ page }) => {
	await install(page, 'Fake Stockfish');
	const n = test.info().repeatEachIndex;
	await page.goto('/games?show=all');
	await page
		.getByLabel('PGN', { exact: true })
		.fill(
			`[White "Analysed ${n}"]\n[Black "Mated"]\n\n1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:58]} 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`
		);
	await page.getByRole('button', { name: 'Import PGN' }).click();
	await page.goto(`/games?show=all&player=Analysed ${n}`);
	await page.getByRole('row', { name: /Mated/ }).getByRole('link').click();

	await page.getByLabel('Analyse with').selectOption({ label: 'Fake Stockfish' });
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	await expect(page.locator('.accuracy')).toContainText(/White \d+\.\d\s+Black \d+\.\d/);

	// Every move is classed, the graph and eval bar show who's winning, and the summary counts.
	await expect(page.locator('.moves .mark')).toHaveCount(7);
	await expect(page.locator('.moves .move[data-san="e4"] .mark')).toHaveAttribute(
		'aria-label',
		'Book'
	);
	const graph = page.getByRole('slider', { name: 'Evaluation graph' });
	await expect(graph).toBeVisible();
	const box = (await graph.boundingBox())!;
	await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'Qxf7#');
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
		'aria-valuetext',
		'1–0'
	);
	await page.keyboard.press('Home');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.clocks')).toHaveText(/3:00\s+●\s*2:58/);
	await page.getByRole('tab', { name: 'Summary' }).click();
	await expect(page.getByRole('row', { name: /Accuracy/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /Book/ })).toBeVisible();

	// The board can be flipped.
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await page.getByRole('button', { name: 'Flip board' }).click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);

	// It's kept, and can be run again.
	await page.reload();
	await expect(page.locator('.accuracy')).toBeVisible();
	await page.getByRole('button', { name: 'Analyse again' }).click();
	await expect(page.locator('.accuracy')).toBeVisible();
});
