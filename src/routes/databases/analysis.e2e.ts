import { expect, test } from '@playwright/test';
import { createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

test('analyse a game on the server and review it', async ({ page }) => {
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-review-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();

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

test('games a sync brings in are analysed automatically; the first import isn’t', async ({
	page
}) => {
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-autoan-${test.info().repeatEachIndex}`;
	await page.goto('/databases/new');
	await page.getByLabel('Analyse new games').check();
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	await createDatabase(page, fan, { until: '2024-01', keepForm: true });

	const analysis = (opponent: string) =>
		page
			.getByRole('row', { name: new RegExp(opponent) })
			.getByRole('cell')
			.last();
	await expect(analysis('alpha')).toHaveText('—');
	await expect(page.getByLabel('Analyse new games with')).toBeChecked();

	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(analysis('beta')).toHaveText(/^\d+\.\d$/);
	await expect(analysis('epsilon')).toHaveText(/^\d+\.\d$/);
	await expect(analysis('alpha')).toHaveText('—');

	// Off, a sync's new games aren't analysed.
	await page.getByLabel('Analyse new games with').uncheck();
	await page.reload();
	await expect(page.getByLabel('Analyse new games with')).not.toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByRole('row', { name: /zeta/ })).toBeVisible();
	await expect(analysis('zeta')).toHaveText('—');
});
