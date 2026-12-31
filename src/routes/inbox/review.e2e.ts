import { expect, test, type Page } from '@playwright/test';
import { analysisOn, createDatabase } from '../databases.helpers';
import { install } from '../engines.helpers';

/** Opens the game of the finished review you're on. */
async function openGame(page: Page) {
	await page.getByRole('link', { name: 'Open game' }).click();
	await expect(page).toHaveURL(/\/databases\/[^/]+\/games\/[^/]+$/);
}

test('review a synced game: notes on both sides’ moves, then finish', async ({ page }) => {
	test.setTimeout(90_000);
	await install(page, 'Fake Stockfish');
	// The fake Chess.com gives `inbox` fans a game where they hang the queen with 2...Qh4.
	const fan = `E2E-Fan-inbox-${test.info().repeatEachIndex}`;
	// Other tests' databases bring games into the Inbox too, and decks wait there along with them.
	const item = (page: Page, opponent: string) =>
		page.getByRole('listitem').filter({ hasText: fan }).filter({ hasText: opponent });
	await createDatabase(page, fan, { until: '2024-01', inbox: 'Fake Stockfish' });
	const database = page.url();
	const reviews = `${database}?list=reviews`;
	await expect(page.getByLabel('Add to Inbox')).toBeChecked();
	await page.getByRole('button', { name: 'Sync' }).click();

	// Once analysed, the games the sync brought in go to the Inbox: those with nothing critical in
	// them (all book moves) are done at once.
	const reviewed = (opponent: string) =>
		page.getByRole('row', { name: new RegExp(opponent) }).getByRole('link', { name: 'Reviewed' });
	// The server analyses one game at a time, so other tests' analyses may go first.
	await expect(async () => {
		await page.reload();
		for (const opponent of ['beta', 'delta', 'epsilon']) {
			await expect(reviewed(opponent)).toBeVisible({ timeout: 500 });
		}
	}).toPass({ timeout: 45_000 });
	await reviewed('beta').click();
	await expect(page.getByText('No notes', { exact: true })).toBeVisible();
	await expect(page.getByText('You didn’t leave any pieces hanging.')).toBeVisible();
	// A button leads back to the list it was opened from.
	const desktop = page.viewportSize()!;
	const phone = { width: 390, height: 844 };
	await page.getByRole('link', { name: 'Back to Database' }).click();
	await expect(page).toHaveURL(/\/databases\/[^/]+$/);

	// You did nothing on those, so they aren't among your reviews.
	const lists = page.getByRole('navigation', { name: 'Lists' });
	await expect(lists.getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
	await lists.getByRole('link', { name: 'Reviews' }).click();
	await expect(page).toHaveURL(reviews);
	await expect(page.getByText('No reviews yet')).toBeVisible();
	await expect(page.getByRole('table')).toHaveCount(0);

	// The old address still leads to the Inbox.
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

	// It's reviewed or passed on; there's nothing else to do with it here.
	await expect(item(page, 'omega').getByRole('button')).toHaveText('Pass');
	await item(page, 'omega').getByRole('link').click();
	const sidebar = page.getByRole('navigation', { name: 'Main' });
	await expect(sidebar.getByRole('link', { name: /^Inbox/ })).toHaveAttribute(
		'aria-current',
		'page'
	);
	// The engine stays out of it until you turn analysis on: no classes, nothing to flag.
	await expect(page.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
	await expect(page.locator('.moves .mark')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /flag/i })).toHaveCount(0);

	// It's saved or cancelled, with no way past it to another game.
	await expect(page.getByRole('link', { name: 'Skip' })).toHaveCount(0);

	// One box: for the game at the start, then for every move, theirs and yours.
	const note = page.getByRole('textbox', { name: /^Note on/ });
	const noted = page.locator('.moves .move.noted');
	const start = page.getByRole('button', { name: 'Start', exact: true });
	await expect(note).toHaveAccessibleName('Note on the game');
	await expect(start).toHaveCount(0);
	await note.fill('Played too fast.');
	await expect(start).toBeVisible();
	// Enter goes on to the next move, still in the box; Shift+Enter is a new line.
	await note.press('Enter');
	await expect(note).toBeFocused();
	await expect(note).toHaveAccessibleName('Note on 1. e4');
	await expect(note).toHaveValue('');
	await page.keyboard.type('Expected this.');
	await page.keyboard.press('Shift+Enter');
	await page.keyboard.type('Really.');
	await expect(note).toHaveValue('Expected this.\nReally.');
	await note.fill('Expected this.');
	await page.keyboard.press('Enter');
	await expect(note).toHaveAccessibleName('Note on 1… e5');
	await note.fill('Just a normal move.');

	// Moves with a note have an icon, and lead back to it.
	await expect(noted).toHaveCount(2);
	await expect(noted.locator('.note-icon')).toHaveCount(2);
	await start.click();
	await expect(note).toHaveValue('Played too fast.');
	await page.locator('.moves .move[data-san="e4"]').click();
	await expect(note).toHaveValue('Expected this.');

	// The panel is as tall as the board beside it.
	const board = (await page.locator('cg-board').boundingBox())!;
	const beside = (await page.locator('.panel').boundingBox())!;
	expect(beside.y).toBeCloseTo(board.y, 0);
	expect(beside.height).toBeCloseTo(board.height, 0);

	// The note is under the moves, and dragging its top edge up takes room from them.
	const box = page.locator('.widget');
	const moves = page.locator('.panel .body');
	const before = { box: (await box.boundingBox())!, moves: (await moves.boundingBox())! };
	expect(before.moves.y + before.moves.height).toBeLessThanOrEqual(before.box.y);
	const grip = (await page.getByRole('separator', { name: 'Resize' }).boundingBox())!;
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
	await page.mouse.down();
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 - 60);
	await page.mouse.up();
	expect((await box.boundingBox())!.height).toBeCloseTo(before.box.height + 60, 0);
	expect((await moves.boundingBox())!.height).toBeCloseTo(before.moves.height - 60, 0);

	// Discarding asks first, as the notes go.
	await page.getByRole('button', { name: 'Review options' }).click();
	await page.getByRole('button', { name: 'Discard review…' }).click();
	await expect(page.getByText(/Its notes are deleted/)).toBeVisible();
	await page.getByRole('button', { name: 'Keep reviewing' }).click();

	// A second pass with the engine: classes, eval bar and the graph, on request only.
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);
	await analysisOn(page);
	await expect(page.getByRole('slider', { name: 'Evaluation graph' })).toBeVisible();
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toBeVisible();
	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.moves .mark')).toHaveCount(5);

	// What you write now is a second note, under your own.
	const engineNote = page.getByRole('textbox', { name: /^Engine note on/ });
	const own = page.getByRole('group', { name: 'On your own' });
	const filled = page.locator('.moves .note-icon.engine');
	await expect(note).toHaveCount(0);
	await expect(own).toContainText('Expected this.');
	await expect(engineNote).toHaveValue('');
	await expect(filled).toHaveCount(0);
	await engineNote.fill('The best move.');
	await expect(filled).toHaveCount(1);
	await expect(noted).toHaveCount(2);
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await page.getByRole('switch', { name: 'Analysis' }).click();
	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.moves .mark')).toHaveCount(0);
	// Off again, the box is your own note's, and the engine one stays out of sight.
	await expect(note).toHaveValue('Expected this.');
	await expect(page.getByText('The best move.')).toHaveCount(0);

	// A note typed right before finishing is kept.
	await page.getByRole('button', { name: 'Last move' }).click();
	await note.fill('Should have seen it.');
	await page.keyboard.press('Enter'); // no move after the last
	await expect(note).toHaveValue('Should have seen it.');
	await page.getByRole('button', { name: 'Finish' }).click();
	// It's finished: its own page has each note beside its position, in the game's order.
	await expect(page).toHaveURL(/\/review\/[^/]+\/finished$/);
	const finished = page.getByRole('list', { name: 'Notes' }).getByRole('listitem');
	await expect(finished).toHaveCount(4);
	await expect(finished.nth(0)).toContainText('Whole game');
	await expect(finished.nth(0)).toContainText('Played too fast.');
	await expect(finished.nth(1)).toContainText(
		/Expected this\.\s*With the engine\s*The best move\./
	);
	await expect(finished.nth(3)).toContainText('Should have seen it.');
	await expect(finished.locator('.mini')).toHaveCount(4);
	// At the top, who played and how the game went.
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S+.* vs .*\S+/);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('omega');
	await expect(page.getByRole('img', { name: 'Evaluation graph' })).toBeVisible();
	// Above them, the queen you hung, by the last move of yours.
	const hung = page.getByRole('table', { name: 'Hung pieces' }).getByRole('row');
	await expect(hung).toHaveCount(2);
	await expect(hung.nth(1)).toContainText(/Queen on h4\s*Hung by this move/);
	await expect(hung.nth(1)).toContainText('Taken');
	await expect(sidebar.getByRole('link', { name: fan })).toHaveAttribute('aria-current', 'page');
	const overview = page.url();

	// Its notes can still be changed, on the board; Done there leads back.
	await page.getByRole('link', { name: 'Edit notes' }).click();
	await expect(note).toHaveValue('Played too fast.');
	await expect(noted).toHaveCount(3);
	await expect(page.getByRole('button', { name: 'Finish' })).toHaveCount(0);
	// Finished, both notes show.
	await page.locator('.moves .move[data-san="e4"]').click();
	await expect(note).toHaveValue('Expected this.');
	await expect(page.getByRole('group', { name: 'With the engine' })).toContainText(
		'The best move.'
	);
	await page.getByRole('button', { name: 'Last move' }).click();
	await note.fill('Should have seen it coming.');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page).toHaveURL(overview);
	await expect(finished.nth(3)).toContainText('Should have seen it coming.');

	// Back leads to where the review was opened, through all that and a reload.
	await page.reload();
	await page.setViewportSize(phone);
	await page.getByRole('link', { name: 'Back to Inbox' }).click();
	await expect(page).toHaveURL(/\/inbox(\?|$)/);
	await page.setViewportSize(desktop);
	await page.goto(overview);

	// The game's Review tab lists the review.
	await openGame(page);
	// The review has an Analysis tab too, so wait until it's gone.
	await expect(page.getByRole('heading', { name: 'Game against omega' })).toBeVisible();
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(page.getByRole('list', { name: 'Your reviews' }).getByRole('listitem')).toHaveText([
		/4 own · 1 with engine/
	]);

	await page.goto('/inbox');
	await expect(item(page, 'omega')).toHaveCount(0);

	// The old addresses of finished reviews lead to the databases, which have them now.
	for (const old of ['/inbox?view=reviewed', '/reviews']) {
		await page.goto(old);
		await expect(page).toHaveURL(/\/databases$/);
	}
	await page.goto(reviews);
	await expect(item(page, 'omega')).toContainText(/\w+ \d+, \d{4}/);
	await expect(item(page, 'omega')).toContainText('4 own · 1 with engine');
	await expect(item(page, 'omega')).toContainText('Played too fast.');

	// It's found by its notes, and stays found after a reload.
	const search = page.getByRole('searchbox', { name: 'Search opponents and notes' });
	await search.fill('no such words');
	await search.press('Enter');
	await expect(page.getByText('No reviews match')).toBeVisible();
	await search.fill('should have SEEN');
	await search.press('Enter');
	await expect(item(page, 'omega')).toBeVisible();
	await page.getByLabel('Result').selectOption('won');
	await expect(item(page, 'omega')).toHaveCount(0);
	await page.getByLabel('Result').selectOption('');
	await expect(item(page, 'omega')).toBeVisible();
	// The page's time control counts here too, and the search stays.
	await page.getByLabel('Time control').selectOption('rapid');
	await expect(page.getByText('No reviews match')).toBeVisible();
	await page.getByLabel('Time control').selectOption('');
	await expect(item(page, 'omega')).toBeVisible();
	await page.reload();
	await expect(search).toHaveValue('should have SEEN');
	await expect(item(page, 'omega')).toBeVisible();

	// It can be opened again.
	await item(page, 'omega').getByRole('link').click();

	// It can be reviewed again from its game; the first review is kept beside it.
	await openGame(page);
	await page.getByRole('tab', { name: 'Review' }).click();
	await page.getByRole('button', { name: 'New Review' }).click();
	await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Past reviews' })).toBeVisible();
	await expect(page.getByText('4 own · 1 with engine')).toBeVisible();

	// A first note on a move, with none on the game, shows too.
	await note.press('Enter');
	await page.keyboard.type('Never mind.');
	await expect(noted).toHaveCount(1);

	// Discarded, nothing of it is kept: back to the first review, and nothing waits.
	await page.getByRole('button', { name: 'Review options' }).click();
	await page.getByRole('button', { name: 'Discard review…' }).click();
	await page.getByRole('button', { name: 'Delete notes' }).click();
	await expect(page).toHaveURL(overview);
	await expect(finished.nth(0)).toContainText('Played too fast.');
	await page.goto('/inbox');
	await expect(item(page, 'omega')).toHaveCount(0);

	// The game's Review tab lists its reviews, opens them, and starts and deletes them.
	await page.goto(reviews);
	await item(page, 'omega').getByRole('link').click();
	await openGame(page);
	await expect(page.getByRole('heading', { name: 'Game against omega' })).toBeVisible();
	const game = page.url();
	const listed = page.getByRole('list', { name: 'Your reviews' }).getByRole('listitem');
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(listed).toHaveText([/4 own · 1 with engine/]);
	await page.getByRole('button', { name: 'New Review' }).click();
	await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
	await page.goto(game);
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(listed).toHaveText([/Not finished/, /4 own · 1 with engine/]);
	await expect(page.getByRole('button', { name: 'New Review' })).toHaveCount(0); // one's under way
	await listed
		.first()
		.getByRole('button', { name: /^Delete/ })
		.click();
	await listed
		.first()
		.getByRole('button', { name: /and its notes$/ })
		.click();
	await expect(listed).toHaveText([/4 own · 1 with engine/]);
	await listed.getByRole('link').click();
	await expect(finished.nth(0)).toContainText('Played too fast.');

	// The database's list deletes them too, once you're sure.
	await page.goto(reviews);
	await item(page, 'omega')
		.getByRole('button', { name: /^Delete/ })
		.click();
	await item(page, 'omega').getByRole('button', { name: 'Keep' }).click();
	await item(page, 'omega')
		.getByRole('button', { name: /^Delete/ })
		.click();
	await item(page, 'omega')
		.getByRole('button', { name: /and its notes$/ })
		.click();
	await expect(item(page, 'omega')).toHaveCount(0);
	await page.goto(game);
	await page.getByRole('tab', { name: 'Review' }).click();
	await expect(page.getByRole('button', { name: 'New Review' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Delete the review of/ })).toHaveCount(0);
});

test('review any game, by hand: it waits for its analysis', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-hand-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await page.getByRole('row', { name: /mated/ }).getByRole('link').click();
	await expect(page.locator('cg-board')).toBeVisible(); // the list has Review buttons too

	await page.getByRole('tab', { name: 'Review' }).click();
	await page.getByRole('button', { name: 'New Review' }).click();
	// The server analyses one game at a time, so other tests' analyses may go first.
	// White mates in four without a mistake: nothing to review, so it's done once analysed.
	const done = page.getByRole('list', { name: 'Your reviews' }).getByRole('link');
	await expect(done).toBeVisible({ timeout: 30_000 });
	await done.click();
	await page.getByRole('link', { name: 'Edit notes' }).click();
	await page.getByRole('textbox', { name: 'Note on the game' }).fill('A quick mate.');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByRole('list', { name: 'Notes' })).toContainText('A quick mate.');

	// With a note on it, it's among your reviews.
	await page.getByRole('link', { name: fan }).click();
	await page.getByRole('link', { name: 'Reviews', exact: true }).click();
	await expect(
		page.getByRole('listitem').filter({ hasText: fan }).filter({ hasText: 'mated' })
	).toBeVisible();
});

test('review a game from its database’s list of games', async ({ page }) => {
	test.setTimeout(60_000);
	await install(page, 'Fake Stockfish');
	const fan = `E2E-Fan-inbox-list-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan);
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
	await expect(page.getByRole('textbox', { name: 'Note on the game' })).toBeVisible();

	// Discarded with nothing written, it isn't asked about, and still waits in the Inbox.
	await page.getByRole('button', { name: 'Review options' }).click();
	await page.getByRole('button', { name: 'Discard review' }).click();
	await expect(page).toHaveURL(/\/inbox$/);
	const waiting = page.getByRole('listitem').filter({ hasText: fan });
	await expect(waiting).toHaveCount(1);

	// Passed on, it's gone from there, and can be reviewed from the list again.
	await waiting.getByRole('button', { name: /^Pass/ }).click();
	await expect(waiting).toHaveCount(0);
	await page.getByRole('link', { name: fan }).click();
	await expect(game.getByRole('button', { name: 'Review' })).toBeVisible();
});
