import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';
import { analysisOn, createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

async function play(page: Page, uci: string, orientation: 'white' | 'black') {
	await click(page, uci.slice(0, 2), orientation);
	await click(page, uci.slice(2, 4), orientation);
}

test('review a synced game: find the mistake, refute it, fix it, and drill it', async ({
	page
}) => {
	test.setTimeout(90_000);
	await install(page, 'Fake Stockfish');
	// The fake Chess.com gives `inbox` fans a game where they hang the queen with 2...Qh4.
	const fan = `E2E-Fan-inbox-${test.info().repeatEachIndex}`;
	// Other tests' databases bring games into Review too.
	const row = (page: Page, opponent: string) =>
		page.getByRole('row').filter({ hasText: fan }).filter({ hasText: opponent });
	// Reviewing new games analyses them, even with analysing new games off.
	await page.goto('/databases/new');
	await page.getByLabel('Review new games').check();
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	await createDatabase(page, fan, { until: '2024-01', keepForm: true });
	await expect(page.getByLabel('Review new games')).toBeChecked();
	await expect(page.getByLabel('Analyse new games with')).not.toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();

	// Once analysed, the games the sync brought in go to Review: those with nothing critical in
	// them (all book moves) straight to the reviewed games.
	await page.goto('/review?view=reviewed');
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(async () => {
		await page.reload();
		for (const opponent of ['beta', 'delta', 'epsilon']) {
			await expect(row(page, opponent)).toBeVisible({ timeout: 500 });
		}
	}).toPass({ timeout: 45_000 });
	await row(page, 'beta').getByRole('link').click();
	await expect(page.getByText(/^Nothing to review/)).toBeVisible();

	await page.goto('/review');
	await expect(row(page, 'omega')).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole('row').filter({ hasText: fan })).toHaveCount(1);
	await expect(row(page, 'alpha')).toHaveCount(0); // the first import isn't new games

	// Filtered by time control.
	await page.getByLabel('Time control').selectOption('daily');
	await expect(row(page, 'omega')).toHaveCount(0);
	await page.getByLabel('Time control').selectOption('blitz');
	await expect(row(page, 'omega')).toBeVisible();
	await page.getByLabel('Time control').selectOption('');

	// A game can be archived out of the inbox…
	await row(page, 'omega')
		.getByRole('button', { name: /^Archive/ })
		.click();
	await expect(row(page, 'omega')).toHaveCount(0);
	// …and put back.
	await page.getByRole('link', { name: 'Archived' }).click();
	await row(page, 'omega')
		.getByRole('button', { name: /^Back to the inbox/ })
		.click();
	await expect(row(page, 'omega')).toHaveCount(0);
	await page.getByRole('link', { name: 'Inbox' }).click();

	await row(page, 'omega').getByRole('link').click();
	await expect(page.getByText(/before the engine says anything/)).toBeVisible();
	// The engine stays out of it: no eval bar, no Analysis tab, no classes.
	await expect(page.getByRole('tab', { name: 'Analysis' })).toHaveCount(0);
	await expect(page.locator('.moves .mark')).toHaveCount(0);

	// The hunt: a note on 1...e5, which gets marked (wrongly), then 2...Qh4.
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.getByRole('tab', { name: 'Notes' }).click();
	await page.getByRole('textbox').fill('Just a normal move.');
	await page.getByRole('button', { name: 'Mark this move' }).click();
	await page.getByRole('tab', { name: 'Moves' }).click();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('m');
	await expect(page.locator('.moves .mark')).toHaveCount(2);
	await page.getByRole('button', { name: 'Done marking (2)' }).click();
	await expect(page.getByRole('status')).toHaveText(
		/You found it\.\s+1 marked move wasn’t critical/
	);
	await page.getByRole('button', { name: 'Go through it' }).click();

	// Refute it, as White: a move that doesn't punish it isn't taken; Nxh4 is, and Black answers.
	await expect(page.getByText('Moment 1 of 1')).toBeVisible();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await play(page, 'd2d3', 'white');
	await expect(page.getByText('d3 isn’t good enough. Try again.')).toBeVisible();
	await play(page, 'f3h4', 'white');
	await expect(page.getByText(/after Nc6 the point is made/)).toBeVisible();
	await page.getByRole('button', { name: 'Find the better move' }).click();

	// The better move, as Black: not the move played, not another queen hang; a hint, then Nc6.
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await play(page, 'd8h4', 'black');
	await expect(page.getByText(/Qh4 is what you played/)).toBeVisible();
	await play(page, 'd8g5', 'black');
	await expect(page.getByText('Qg5 isn’t good enough. Try again.')).toBeVisible();
	await page.getByRole('button', { name: 'Hint: the piece' }).click();
	await play(page, 'b8c6', 'black');
	await expect(page.getByText('Nc6 is the move.')).toBeVisible();
	await page.getByRole('button', { name: 'Why did it happen?' }).click();

	// Why: the note from the hunt is there to help.
	await expect(page.getByText('You thought:')).toHaveCount(0); // the note was on 1...e5
	// A tip says what happened, and starts the answer.
	await expect(page.getByRole('list', { name: 'Tips' })).toHaveText(
		'Hung piece: Nxh4 wins your queen.'
	);
	await expect(page.getByRole('radio', { name: 'Missed their threat' })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await page.getByLabel(/Lesson/).fill('Check what attacks the queen.');
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByText('Reviewed.')).toBeVisible();
	// Both needed help: a wrong try at the refutation, a hint for the better move.
	await expect(page.getByText('2 puzzles added.')).toBeVisible();

	// The game's analysis shows the review.
	await page.getByRole('link', { name: 'See the analysis' }).click();
	await analysisOn(page);
	await expect(page.getByText('Missed their threat')).toBeVisible();
	await expect(page.getByText('Check what attacks the queen.')).toBeVisible();
	await expect(page.getByText('You thought: “Just a normal move.”')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Your review' })).toBeVisible();
	// The move's tips and phase show with its class.
	await page.getByRole('button', { name: '2… Qh4' }).click();
	await expect(page.locator('.caption .tip')).toHaveText('Hung piece');
	await expect(page.locator('.caption .phase')).toHaveText('opening');

	await page.goto('/review');
	await expect(row(page, 'omega')).toHaveCount(0);

	// It's kept with the reviewed games, and can be opened again.
	await page.getByRole('link', { name: 'Reviewed' }).click();
	await expect(row(page, 'omega').getByRole('cell')).toHaveText([
		/\w+ \d+, \d{4}/,
		'omega1500',
		'Black',
		'—',
		'3 min',
		fan,
		'1 of 1',
		'2'
	]);
	await row(page, 'omega').getByRole('link').click();
	const moments = page.getByRole('list', { name: 'Moments' });
	await expect(moments).toContainText('2… Qh4');
	await expect(moments).toContainText(
		'Refutation solved with help · Better move solved with help · Missed their threat'
	);
	await expect(moments).toContainText('Check what attacks the queen.');

	// The puzzles, in either order: the better move as Black, and the refutation as White.
	await page
		.getByRole('link', { name: /^Puzzles/ })
		.first()
		.click();
	for (let i = 0; i < 2; i++) {
		const caption = page.locator('.caption');
		await expect(caption).toHaveText(/to move: (find the best move|punish the mistake)\./);
		// A new puzzle: nothing answered yet.
		await expect(page.locator('.verdict')).toHaveCount(0);
		if (/Black/.test((await caption.textContent())!)) await play(page, 'b8c6', 'black');
		else await play(page, 'f3h4', 'white');
		await expect(page.getByText(/^Correct/)).toBeVisible();
		await expect(page.getByText('Missed their threat')).toBeVisible();
		// Easy: a new puzzle graded Good comes back in this session.
		await page.keyboard.press('4');
	}
	await expect(page.getByText('Puzzles finished: 2 of 2 solved.')).toBeVisible();
});

test('review any game, by hand: it waits for its analysis', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-hand-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();

	await page.getByRole('button', { name: 'Review', exact: true }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	// White mates in four without a mistake: nothing to review, so it's done once analysed.
	await expect(page.getByRole('link', { name: 'Your review' })).toBeVisible({ timeout: 30_000 });
	await page.getByRole('link', { name: 'Your review' }).click();
	await expect(page.getByText(/^Nothing to review/)).toBeVisible();

	await page.goto('/review?view=reviewed');
	await expect(
		page.getByRole('row').filter({ hasText: fan }).filter({ hasText: 'mated' })
	).toBeVisible();
});
