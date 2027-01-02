import { expect, test } from '@playwright/test';
import { analysisOn, createDatabase, databaseSettings, newDatabase } from '../databases.helpers';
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

	// Turning analysis on analyses the game with the engine picked.
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await page.getByLabel('Engine', { exact: true }).selectOption({ label: 'Fake Stockfish' });
	await analysisOn(page);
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

	// On a phone the bar lies under the board, which stays where it is without it.
	const desktop = page.viewportSize()!;
	await page.setViewportSize({ width: 393, height: 793 });
	const meter = page.getByRole('meter', { name: 'Evaluation' });
	const cg = page.locator('cg-board');
	await expect(meter).toHaveCount(1);
	await expect(async () => {
		const [bar, board] = [(await meter.boundingBox())!, (await cg.boundingBox())!];
		expect(bar.y).toBeGreaterThanOrEqual(board.y + board.height);
		// Inside its card's border.
		expect(bar.width).toBeCloseTo(board.width - 2, 0);
	}).toPass();
	const withBar = await cg.boundingBox();
	await page.getByRole('switch', { name: 'Analysis' }).click();
	await expect(meter).toHaveCount(0);
	expect(await cg.boundingBox()).toEqual(withBar);
	await page.getByRole('switch', { name: 'Analysis' }).click();
	await expect(meter).toHaveAttribute('aria-valuetext', '1–0');
	// Under the bar is the best line, on every tab; there's none once the game is over.
	const best = page.getByRole('button', { name: 'Best lines' });
	await expect(best).toHaveCount(0);
	await page.getByRole('tab', { name: 'Moves' }).click();
	await page.getByRole('button', { name: 'First move' }).click();
	await expect(best).toHaveText(/1\.\s*e4\s*e5\s*2\.\s*♘f3/);
	await expect(best).toBeInViewport();
	// A tap shows more lines, each with its score.
	const closed = (await best.boundingBox())!.height;
	await best.click();
	await expect(best).toHaveAttribute('aria-expanded', 'true');
	await expect(best).toContainText('+0.35');
	// Open, it has room for all three, however many are in.
	expect((await best.boundingBox())!.height).toBe(3 * closed);
	await best.click();
	await expect(best).not.toContainText('+0.35');
	await page.getByRole('button', { name: 'Last move' }).click();
	// However far the moves are scrolled, as in a longer game, another tab opens at its top.
	const short = await page.addStyleTag({ content: '.panel .body { max-height: 4rem; }' });
	const panel = page.getByRole('tabpanel');
	await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
	expect(await panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await expect(page.getByRole('heading', { name: 'This game' })).toBeAttached();
	expect(await panel.evaluate((el) => el.scrollTop)).toBe(0);
	// The moves still open at the selected one.
	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.moves .move.current')).toBeInViewport({ ratio: 0.9 });
	await short.evaluate((el) => (el as Element).remove());
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await page.setViewportSize(desktop);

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
	await createDatabase(page, fan, { until: '2024-01', analyse: 'Fake Stockfish' });

	const analysis = (opponent: string) =>
		page.getByRole('row', { name: new RegExp(opponent) }).locator('.accuracy');
	await expect(analysis('alpha')).toHaveText('—');
	await expect(page.getByLabel('Analyse new games')).toBeChecked();

	await page.getByRole('button', { name: 'Sync' }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(analysis('beta')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(analysis('epsilon')).toHaveText(/^\d+\.\d\s*\d+\.\d$/, { timeout: 30_000 });
	await expect(analysis('alpha')).toHaveText('—');

	// Off, a sync's new games aren't analysed.
	await databaseSettings(page);
	await page.getByLabel('Analyse new games').uncheck();
	await page.reload();
	await expect(page.getByLabel('Analyse new games')).not.toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByRole('row', { name: /zeta/ })).toBeVisible();
	await expect(analysis('zeta')).toHaveText('—');
});

test('your own new games are analysed for the Inbox unless you say otherwise', async ({ page }) => {
	await install(page, 'Fake Stockfish');
	await newDatabase(page);
	const mine = page.getByRole('checkbox', { name: 'My Account' });
	const analyse = page.getByLabel('Analyse new games');
	const inbox = page.getByLabel('Add to Inbox');
	await mine.uncheck();
	await expect(analyse).not.toBeChecked();
	await expect(inbox).not.toBeChecked();
	await mine.check();
	await expect(analyse).toBeChecked();
	await expect(inbox).toBeChecked();

	// The Inbox needs the analysis.
	await analyse.uncheck();
	await expect(inbox).not.toBeChecked();
	await inbox.check();
	await expect(analyse).toBeChecked();

	// So it does in the settings.
	await createDatabase(page, `E2E-Fan-linked-${test.info().repeatEachIndex}`);
	await databaseSettings(page);
	const saved = () => page.waitForResponse((r) => r.url().includes('?/automation') && r.ok());
	await Promise.all([saved(), inbox.check()]);
	await page.reload();
	await databaseSettings(page);
	await expect(inbox).toBeChecked();
	await expect(analyse).toBeChecked();
	await Promise.all([saved(), analyse.uncheck()]);
	await page.reload();
	await databaseSettings(page);
	await expect(inbox).not.toBeChecked();
	await expect(analyse).not.toBeChecked();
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
	// Only one of the games is finished: a win by mate on the fourth move.
	const openings = page.getByRole('region', { name: 'Top 5 openings' });
	await expect(openings.locator('tbody tr')).toHaveCount(1);
	await expect(openings.locator('tbody tr')).toContainText(/King's Pawn Game\s*1\s*0\s*0\s*100%/);
	const numbers = page.getByRole('region', { name: 'Your games' });
	await expect(numbers).toContainText(/fastest checkmate\s*4 moves/);
	await expect(page.getByRole('region', { name: 'Accuracy' })).toContainText(
		/\d+% average over 2 games/
	);
	// These games are from 2024: none in the last week, both in all time.
	const range = page.getByLabel('Games the stats cover');
	await range.selectOption('Last 7 days');
	await expect(page.getByText('No analysed games in this time.')).toBeVisible();
	await expect(page.getByText('No finished games in this time.')).toBeVisible();
	const tactics = page.getByRole('region', { name: 'Tactics' });
	await expect(tactics).toContainText('this time has 0');
	await range.selectOption('All time');
	await expect(tactics).toContainText('Analyse at least 10 games');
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
	await expect(page.getByLabel('Analyse new games')).not.toBeChecked();
});
