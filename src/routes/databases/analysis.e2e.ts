import { expect, test } from '@playwright/test';
import { analysisOn, createDatabase, databaseSettings } from '../databases.helpers';
import { install } from '../engines.helpers';

test('analyse a game on the server and review it', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-review-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();

	// With analysis off, nothing of it shows.
	await expect(page.locator('.moves .move')).toHaveCount(7);
	await expect(page.locator('.moves .mark')).toHaveCount(0);
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);

	await analysisOn(page);
	await page.getByLabel('Engine', { exact: true }).selectOption({ label: 'Fake Stockfish' });
	await page.getByRole('button', { name: 'Analyse', exact: true }).click();
	const accuracy = page.getByRole('row', { name: /Accuracy \d+\.\d \d+\.\d/ });
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(accuracy).toBeVisible({ timeout: 30_000 });
	// Each side's numbers stand under the player's name.
	await expect(page.getByRole('columnheader', { name: fan })).toBeVisible();
	await expect(page.getByRole('columnheader', { name: 'mated' })).toBeVisible();
	await expect(page.getByRole('row', { name: /Book \d+ \d+/ })).toBeVisible();

	// The graph goes to a move; the eval bar shows who's winning there.
	const graph = page.getByRole('slider', { name: 'Evaluation graph' });
	const box = (await graph.boundingBox())!;
	await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
		'aria-valuetext',
		'1–0'
	);

	// Every move is classed in the move list.
	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.moves .move.current')).toHaveAttribute('data-san', 'Qxf7#');
	await expect(page.locator('.moves .mark')).toHaveCount(7);
	await expect(page.locator('.moves .move[data-san="e4"] .mark')).toHaveAttribute(
		'aria-label',
		'Book'
	);
	await page.keyboard.press('Home');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.clock.white')).toHaveText('3:00');
	await expect(page.locator('.clock.black')).toHaveText('2:58');

	// Off again, it all goes: marks, eval bar, graph.
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await page.getByRole('switch', { name: 'Analysis' }).click();
	await expect(graph).toHaveCount(0);
	await expect(accuracy).toHaveCount(0);
	// Only blurred stand-ins are left, with none of the game's numbers.
	await expect(page.getByRole('rowheader', { name: 'Blunder' })).toBeVisible();
	await expect(page.locator('table td .ghost').first()).toHaveText('80.0');
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);
	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.moves .mark')).toHaveCount(0);

	// The board can be flipped.
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await page.getByRole('button', { name: 'Flip board' }).click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);

	// The analysis is kept, with nothing left to ask for.
	// Analysis starts off again.
	await page.reload();
	await expect(page.locator('.moves .mark')).toHaveCount(0);
	await analysisOn(page);
	await expect(accuracy).toBeVisible();
	await expect(page.getByRole('button', { name: /^Analyse/ })).toHaveCount(0);
});

test('games a sync brings in are analysed automatically; the first import isn’t', async ({
	page
}) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-autoan-${test.info().repeatEachIndex}`;
	await page.goto('/databases/new');
	await page.getByLabel('Analyse newly synced games').check();
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	await createDatabase(page, fan, { until: '2024-01', keepForm: true });

	const analysis = (opponent: string) =>
		page.getByRole('row', { name: new RegExp(opponent) }).locator('.accuracy');
	await expect(analysis('alpha')).toHaveText('—');
	await expect(page.getByLabel('Analyse newly synced games')).toBeChecked();

	await page.getByRole('button', { name: 'Sync' }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(analysis('beta')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(analysis('epsilon')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(analysis('alpha')).toHaveText('—');

	// Off, a sync's new games aren't analysed.
	await databaseSettings(page);
	await page.getByLabel('Analyse newly synced games').uncheck();
	await page.reload();
	await expect(page.getByLabel('Analyse newly synced games')).not.toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByRole('row', { name: /zeta/ })).toBeVisible();
	await expect(analysis('zeta')).toHaveText('—');
});

test('analyse all of a database’s games at once', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	await createDatabase(page, `E2E-Fan-all-${test.info().repeatEachIndex}`, { until: '2024-01' });
	const analysis = (opponent: string) =>
		page.getByRole('row', { name: new RegExp(opponent) }).locator('.accuracy');
	await expect(analysis('alpha')).toHaveText('—');

	await databaseSettings(page);
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	const all = page.getByRole('button', { name: 'Analyse all games' });
	await all.click();
	// With every game analysed or waiting to be, there's nothing left to ask for.
	await expect(all).toBeDisabled();
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(analysis('alpha')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(analysis('mated')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(page.getByRole('region', { name: 'Rating' })).toContainText('1500');
	await expect(page.getByRole('region', { name: 'Accuracy' })).toHaveCount(0);
	const views = page.getByRole('navigation', { name: 'Views' });
	await views.getByRole('link', { name: 'Stats' }).click();
	const openings = page.getByRole('region', { name: 'Openings' });
	const soFar = openings.getByRole('list', { name: 'Moves so far' });
	const next = openings.getByRole('list', { name: 'Next moves' }).getByRole('button').first();
	const board = page.getByTestId('opening-board');
	// A move pointed at lights up on the sunburst and shows its board; clicked, the line goes on from it.
	await expect(board).toHaveCount(0);
	await next.hover();
	await expect(openings.locator('path.lit')).toHaveCount(1);
	await expect(board).toBeVisible();
	await next.click();
	await expect(soFar.getByRole('button')).toHaveCount(2);
	await openings.getByRole('button', { name: 'Expand openings' }).click();
	const large = page.getByRole('dialog', { name: 'Openings' });
	await large.getByRole('button', { name: 'Start' }).click();
	await large.getByRole('list', { name: 'Next moves' }).getByRole('button').first().hover();
	await expect(board).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(large).toHaveCount(0);
	await expect(soFar).toHaveCount(0);
	await expect(page.getByRole('region', { name: 'Accuracy' })).toContainText(
		/\d+% average over 2 games/
	);
	// These games are from 2024: none in the last week, both in all time.
	const range = page.getByLabel('Games the stats cover');
	await range.selectOption('Last 7 days');
	await expect(page.getByText('No analysed games in this time.')).toBeVisible();
	await expect(page.getByText('No finished games in this time.')).toBeVisible();
	await range.selectOption('All time');
	await expect(page.getByRole('region', { name: 'Accuracy' })).toContainText('over 2 games');
	// Touching the start of the accuracy line opens the game there, not the latest.
	const chart = page.getByRole('region', { name: 'Accuracy' }).locator('a.plot');
	const latest = await chart.getAttribute('href');
	const box = (await chart.boundingBox())!;
	const touch = { pointerType: 'touch', clientX: box.x + 1, clientY: box.y + box.height / 2 };
	await chart.dispatchEvent('pointerdown', touch);
	await chart.dispatchEvent('pointerleave', touch);
	await expect(chart).not.toHaveAttribute('href', latest!);
	// Analysing new games stays as it was.
	await views.getByRole('link', { name: 'Overview' }).click();
	await expect(page.getByLabel('Analyse newly synced games')).not.toBeChecked();
});
