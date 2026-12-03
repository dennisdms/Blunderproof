import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { click } from '../board.helpers';

const fakeEngine = fileURLToPath(
	new URL('../../../tests/fixtures/fake-engine.js', import.meta.url)
);

test('add an engine, analyse a deck with it, then delete it', async ({ page }) => {
	// Repeated runs share one database, so each gets its own names.
	const n = test.info().repeatEachIndex;
	await page.goto('/decks');
	await page.getByRole('link', { name: 'Engines' }).click();
	await expect(page.getByRole('heading', { name: 'Engines' })).toBeVisible();
	await page.getByLabel('Name', { exact: true }).fill(`Fake ${n}`);
	await page.getByLabel('Files').setInputFiles(fakeEngine);
	await page.getByRole('button', { name: 'Add engine' }).click();
	await expect(page.getByText(`Added Fake ${n}.`)).toBeVisible();
	const row = page.getByRole('listitem').filter({ hasText: `Fake ${n}` });
	await expect(row.getByText('Ready: Fake Engine 1')).toBeVisible();

	await page.goto('/decks');
	await page.getByLabel('Deck name').fill(`Analysed ${n}`);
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

	await page.goto('/engines');
	await row.getByRole('button', { name: 'Delete', exact: true }).click();
	await row.getByRole('button', { name: `Delete Fake ${n}` }).click();
	await expect(row).toHaveCount(0);
});
