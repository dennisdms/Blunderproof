import { expect, test } from '@playwright/test';
import { click } from '../board.helpers';

const FAKE = 'tests/fixtures/fake-engine';
const BROKEN = 'tests/fixtures/broken-engine';

test('upload an engine, analyse a deck with it, then delete it', async ({ page }) => {
	await page.goto('/decks');
	await page.getByRole('link', { name: 'Engines' }).click();
	await expect(page.getByRole('heading', { name: 'Engines', level: 1 })).toBeVisible();
	await expect(page.getByText(/This server runs .+, so choose the/)).toBeVisible();

	// Something that isn't an engine is turned away with the reason.
	await page.getByLabel('Engine file').setInputFiles(BROKEN);
	await page.getByRole('button', { name: 'Add engine' }).click();
	await expect(page.getByRole('alert')).toContainText('exit code 3');

	await page.getByLabel('Engine file').setInputFiles(FAKE);
	await page.getByRole('button', { name: 'Add engine' }).click();
	await expect(page.getByRole('status')).toHaveText('Added Fake Engine 1.');
	// Repeated runs upload the same engine, so this one is the row marked as just added.
	const row = page.getByRole('listitem').filter({ hasText: 'Just added.' });
	await expect(row).toContainText('Fake Engine 1');

	await page.goto('/decks');
	await page.getByLabel('Deck name').fill(`Analysed ${test.info().repeatEachIndex}`);
	await page.getByRole('button', { name: 'Create deck' }).click();
	await expect(page.locator('cg-board')).toBeVisible();

	// Analysis starts off; turning it on shows the eval bar and the engine's line.
	await page.getByRole('tab', { name: 'Analysis' }).click();
	const toggle = page.getByRole('switch', { name: 'Analysis' });
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveCount(0);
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
	await page.reload();
	await page.getByRole('tab', { name: 'Analysis' }).click();
	await expect(page.getByRole('switch', { name: 'Analysis' })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await expect(lines).toContainText('+0.35');
});

test('delete an engine', async ({ page }) => {
	await page.goto('/engines');
	await page.getByLabel('Engine file').setInputFiles(FAKE);
	await page.getByRole('button', { name: 'Add engine' }).click();
	const row = page.getByRole('listitem').filter({ hasText: 'Just added.' });
	await expect(row).toBeVisible();
	await row.getByRole('button', { name: 'Delete', exact: true }).click();
	await row.getByRole('button', { name: 'Delete Fake Engine 1' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Just added.' })).toHaveCount(0);
});
