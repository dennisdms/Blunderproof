import { expect, test, type Page } from '@playwright/test';
import { analysisOn, createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

test('review a synced game: notes on both sides’ moves, then finish', async ({ page }) => {
	test.setTimeout(90_000);
	await install(page, 'Fake Stockfish');
	// The fake Chess.com gives `inbox` fans a game where they hang the queen with 2...Qh4.
	const fan = `E2E-Fan-inbox-${test.info().repeatEachIndex}`;
	// Other tests' databases bring games into the Inbox too, and decks wait there along with them.
	const item = (page: Page, opponent: string) =>
		page.getByRole('listitem').filter({ hasText: fan }).filter({ hasText: opponent });
	// Reviewing new games analyses them, even with analysing new games off.
	await page.goto('/databases/new');
	await page.getByLabel('Add newly synced games to Inbox').check();
	await page.getByLabel('Engine for new games').selectOption({ label: 'Fake Stockfish' });
	await createDatabase(page, fan, { until: '2024-01', keepForm: true });
	await expect(page.getByLabel('Add newly synced games to Inbox')).toBeChecked();
	await expect(page.getByLabel('Analyse newly synced games')).not.toBeChecked();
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
	await expect(page.getByRole('status')).toContainText('reviewed');
	await expect(page.getByRole('textbox', { name: /Notes on the game/ })).toBeVisible();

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
	// The engine stays out of it: no Analysis tab, no classes, nothing to flag.
	await expect(page.getByRole('tab', { name: 'Analysis' })).toHaveCount(0);
	await expect(page.locator('.moves .mark')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /flag/i })).toHaveCount(0);

	// The box is there from the start, for the game, and on every move, theirs and yours.
	const note = page.getByRole('textbox');
	await expect(page.getByText('Notes on the game')).toBeVisible();
	await note.fill('Played too fast.');
	await page.getByRole('button', { name: 'Forward' }).click();
	await expect(page.getByText(/Notes on their move/)).toBeVisible();
	await expect(note).toHaveValue('');
	await note.fill('Expected this.');
	await page.getByRole('button', { name: 'Forward' }).click();
	await expect(page.getByText(/Notes on your move/)).toBeVisible();
	await note.fill('Just a normal move.');
	await expect(page.locator('.moves .noted')).toHaveCount(2);

	// It stays while the notes are listed, and a note leads to its move.
	await page.getByRole('tab', { name: 'Review' }).click();
	const notes = page.getByRole('list', { name: 'Notes' });
	await expect(notes.getByRole('listitem')).toHaveCount(3);
	await expect(note).toHaveValue('Just a normal move.');
	await notes.getByRole('button', { name: '1. e4' }).click();
	await expect(note).toHaveValue('Expected this.');

	// At the end of the game, Forward turns into a check that finishes; a note just typed is kept.
	await expect(page.getByRole('button', { name: 'Finish review' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Last move' }).click();
	await note.fill('Should have seen it.');
	await page.getByRole('button', { name: 'Finish review' }).click();
	await expect(page.getByRole('status')).toContainText('reviewed');
	await expect(page.getByRole('button', { name: 'Finish review' })).toHaveCount(0);
	await page.reload();
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(notes.getByRole('listitem')).toHaveCount(4);
	await expect(notes).toContainText('Should have seen it.');

	// The game's analysis shows the notes, and no moments that weren't gone through.
	await page.getByRole('link', { name: 'See the analysis' }).click();
	await analysisOn(page);
	await expect(page.getByText('Expected this.')).toBeVisible();
	await expect(page.getByText('Played too fast.')).toBeVisible();
	await expect(page.locator('.reviewed .verdict')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Your review' })).toBeVisible();

	await page.goto('/inbox');
	await expect(item(page, 'omega')).toHaveCount(0);

	// It's kept with the reviewed games, and can be opened again.
	await page.getByRole('link', { name: 'Reviewed' }).click();
	await expect(item(page, 'omega')).toContainText(/Reviewed \w+ \d+/);
	await expect(item(page, 'omega')).not.toContainText('Found');
	await item(page, 'omega').getByRole('link').click();

	// It can be reviewed again from the start; the first review is kept beside it.
	await page.getByRole('tab', { name: 'Review' }).click();
	await page.getByRole('button', { name: 'New Review' }).click();
	await expect(note).toHaveValue('');
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(page.getByRole('heading', { name: 'Past reviews' })).toBeVisible();
	await expect(page.getByText('4 notes')).toBeVisible();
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
	await expect(page.getByRole('status')).toContainText('reviewed');
	await expect(page.getByRole('textbox', { name: /Notes on the game/ })).toBeVisible();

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
	await expect(page.getByRole('textbox', { name: /Notes on the game/ })).toBeVisible();
});
