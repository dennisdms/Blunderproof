import { expect, test, type Page } from '@playwright/test';
import { click } from '../board.helpers';
import { analysisOn, createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

async function play(page: Page, uci: string, orientation: 'white' | 'black') {
	await click(page, uci.slice(0, 2), orientation);
	await click(page, uci.slice(2, 4), orientation);
}

test('review a synced game: find the mistake, refute it, fix it, and say why', async ({ page }) => {
	test.setTimeout(90_000);
	await install(page, 'Fake Stockfish');
	// The fake Chess.com gives `inbox` fans a game where they hang the queen with 2...Qh4.
	const fan = `E2E-Fan-inbox-${test.info().repeatEachIndex}`;
	// Other tests' databases bring games into the Inbox too, and decks wait there along with them.
	const item = (page: Page, opponent: string) =>
		page.getByRole('listitem').filter({ hasText: fan }).filter({ hasText: opponent });
	// Reviewing new games analyses them, even with analysing new games off.
	await page.goto('/databases/new');
	await page.getByLabel('Review new games').check();
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	await createDatabase(page, fan, { until: '2024-01', keepForm: true });
	await expect(page.getByLabel('Review new games')).toBeChecked();
	await expect(page.getByLabel('Analyse new games')).not.toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();

	// Once analysed, the games the sync brought in go to the Inbox: those with nothing critical in
	// them (all book moves) straight to the reviewed games.
	await page.goto('/inbox?view=reviewed');
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(async () => {
		await page.reload();
		for (const opponent of ['beta', 'delta', 'epsilon']) {
			await expect(item(page, opponent)).toBeVisible({ timeout: 500 });
		}
	}).toPass({ timeout: 45_000 });
	await item(page, 'beta').getByRole('link').click();
	await expect(page.getByText(/^Nothing to review/)).toBeVisible();

	// The old address still leads there.
	await page.goto('/review');
	await expect(page).toHaveURL(/\/inbox$/);
	await expect(item(page, 'omega')).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole('listitem').filter({ hasText: fan })).toHaveCount(1);
	await expect(item(page, 'alpha')).toHaveCount(0); // the first import isn't new games

	// Filtered by time control.
	await page.getByLabel('Time control').selectOption('daily');
	await expect(item(page, 'omega')).toHaveCount(0);
	await page.getByLabel('Time control').selectOption('blitz');
	await expect(item(page, 'omega')).toBeVisible();
	await page.getByLabel('Time control').selectOption('');

	// A game can be archived out of the inbox…
	await item(page, 'omega')
		.getByRole('button', { name: /^Archive/ })
		.click();
	await expect(item(page, 'omega')).toHaveCount(0);
	// …and put back.
	await page.getByRole('link', { name: 'Archived' }).click();
	await item(page, 'omega')
		.getByRole('button', { name: /^Back to the inbox/ })
		.click();
	await expect(item(page, 'omega')).toHaveCount(0);
	await page.getByRole('link', { name: 'Waiting', exact: true }).click();

	await item(page, 'omega').getByRole('link').click();
	await expect(page.getByRole('tab', { name: 'Review' })).toHaveAttribute('aria-selected', 'true');
	// The engine stays out of it: no eval bar, no Analysis tab, no classes.
	await expect(page.getByRole('tab', { name: 'Analysis' })).toHaveCount(0);
	await expect(page.locator('.moves .mark')).toHaveCount(0);

	// The instructions wait behind the ? beside Flag.
	await expect(page.getByText(/before the engine says anything/)).toHaveCount(0);
	await page.getByRole('button', { name: 'How this works' }).click();
	await expect(page.getByText(/before the engine says anything/)).toBeVisible();

	// The hunt: a note on 1...e5, which gets flagged (wrongly), then 2...Qh4, by its key.
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.getByRole('textbox').fill('Just a normal move.');
	await page.getByRole('button', { name: 'Flag this move' }).click();
	await expect(page.getByRole('button', { name: 'Flagged' })).toBeVisible();
	await page.getByRole('tab', { name: 'Moves' }).click();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('f');
	await expect(page.locator('.moves .mark')).toHaveCount(2);
	// At the end of the game, Forward turns into a check that finishes the hunt.
	await expect(page.getByRole('button', { name: 'Done flagging' })).toHaveCount(0);
	await page.keyboard.press('End');
	await expect(page.getByRole('button', { name: 'Forward' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Done flagging' }).click();
	await expect(page.getByRole('status')).toHaveText(
		/You found it\.\s+1 flagged move wasn’t critical/
	);
	await page.getByRole('button', { name: 'Go through it' }).click();

	// Refute it, as White: a move that doesn't punish it isn't taken; Nxh4 is, and Black answers.
	await expect(page.getByText('Moment 1 of 1')).toBeVisible();
	const now = page.getByRole('list', { name: 'Steps' }).locator('[aria-current=step]');
	await expect(now).toContainText('Punish it');
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await play(page, 'd2d3', 'white');
	await expect(page.getByText('d3 isn’t good enough. Try again.')).toBeVisible();
	await play(page, 'f3h4', 'white');
	await expect(page.getByText(/after Nc6 the point is made/)).toBeVisible();
	await page.getByRole('button', { name: 'Find the better move' }).click();
	await expect(now).toContainText('Play better');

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
	await expect(page.getByText('You found 1 of 1 on your first look.')).toBeVisible();

	// The game's analysis shows the review.
	await page.getByRole('link', { name: 'See the analysis' }).click();
	await analysisOn(page);
	await expect(page.getByText('Missed their threat')).toBeVisible();
	await expect(page.getByText('Check what attacks the queen.')).toBeVisible();
	await expect(page.getByText('You thought: “Just a normal move.”')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Your review' })).toBeVisible();

	await page.goto('/inbox');
	await expect(item(page, 'omega')).toHaveCount(0);

	// Home brings the lesson back, and counts what went wrong.
	await page.goto('/');
	const lesson = page.getByRole('region', { name: 'A lesson you wrote' });
	await expect(lesson).toContainText('Check what attacks the queen.');
	await expect(lesson.getByRole('link')).toContainText('against omega');
	await expect(page.getByRole('region', { name: 'Why moves went wrong' })).toContainText(
		'Missed their threat'
	);
	await expect(
		page.getByRole('region', { name: 'Latest games' }).getByRole('listitem')
	).toHaveCount(5);
	await page.goto('/inbox');

	// It's kept with the reviewed games, and can be opened again.
	await page.getByRole('link', { name: 'Reviewed' }).click();
	await expect(item(page, 'omega')).toContainText(
		new RegExp(
			`Game against omega\\s*1500\\s*3 min as Black, ${fan}\\s*Found 1 of 1\\s*Reviewed \\w+ \\d+`
		)
	);
	await item(page, 'omega').getByRole('link').click();
	const moments = page.getByRole('list', { name: 'Moments' });
	await expect(moments).toContainText('2… Qh4');
	await expect(moments).toContainText(
		'Refutation solved with help · Better move solved with help · Missed their threat'
	);
	await expect(moments).toContainText('Check what attacks the queen.');

	// It can be reviewed again from the start; the first review is kept beside it.
	await page.getByRole('tab', { name: 'Review' }).click();
	await page.getByRole('button', { name: 'New Review' }).click();
	await expect(page.getByRole('heading', { name: 'Past reviews' })).toBeVisible();
	await expect(page.getByText('found 1 of 1 on the first look')).toBeVisible();
	await expect(page.getByRole('button', { name: 'How this works' })).toBeVisible();
	await page.getByRole('button', { name: 'Archive' }).click();
	await expect(page).toHaveURL(/\/inbox$|\/review\//);
});

test('review any game, by hand: it waits for its analysis', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-hand-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();
	await expect(page.locator('cg-board')).toBeVisible(); // the list has Review buttons too

	await page.getByRole('button', { name: 'Review', exact: true }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	// White mates in four without a mistake: nothing to review, so it's done once analysed.
	await expect(page.getByRole('link', { name: 'Your review' })).toBeVisible({ timeout: 30_000 });
	await page.getByRole('link', { name: 'Your review' }).click();
	await expect(page.getByText(/^Nothing to review/)).toBeVisible();

	await page.goto('/inbox?view=reviewed');
	await expect(
		page.getByRole('listitem').filter({ hasText: fan }).filter({ hasText: 'mated' })
	).toBeVisible();
});

test('review a game from its database’s list of games', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-inbox-list-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan);
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	const game = page.getByRole('row', { name: /omega/ });
	await expect(game.locator('.accuracy')).toHaveText('—');

	// It's analysed first, which gives its accuracy too; then the button opens the review.
	await game.getByRole('button', { name: 'Review' }).click();
	await expect(game.getByRole('button', { name: 'Preparing…' })).toBeDisabled();
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(game.getByRole('link', { name: 'Review', exact: true })).toBeVisible({
		timeout: 30_000
	});
	await expect(game.locator('.accuracy')).toHaveText(/^\d+\.\d\s*\d+\.\d$/);
	await game.getByRole('link', { name: 'Review', exact: true }).click();
	await expect(page).toHaveURL(/\/review\//);
	await expect(page.getByRole('button', { name: 'How this works' })).toBeVisible();
});
