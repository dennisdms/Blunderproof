import { expect, test } from '@playwright/test';
import { click } from '../board.helpers';

test('the analysis board names openings and plays their moves', async ({ page }) => {
	await page.goto('/');
	const nav = page.getByRole('navigation', { name: 'Main' });
	await nav.getByRole('link', { name: 'Tools' }).click();
	await page.getByRole('link', { name: /Analysis board/ }).click();
	await expect(page).toHaveURL('/tools/analysis');
	await expect(nav.getByRole('link', { name: 'Tools' })).toHaveAttribute('aria-current', 'page');

	await page.getByRole('tab', { name: 'Openings' }).click();
	const panel = page.getByRole('tabpanel');
	const moves = panel.getByRole('list', { name: 'Opening moves' }).getByRole('listitem');
	await expect(moves).toHaveCount(20);

	// A move played on the board, then ones from the list.
	await click(page, 'e2');
	await click(page, 'e4');
	await expect(panel.getByRole('heading')).toHaveText("King's Pawn Game");
	await moves.filter({ hasText: 'Sicilian Defense' }).getByRole('button').click();
	await expect(panel.getByRole('heading')).toHaveText('Sicilian Defense');

	// The move under the pointer is sketched on the board.
	const arrows = page.locator('svg.cg-shapes > g > g');
	await page.getByRole('heading', { name: 'Analysis board' }).hover();
	await expect(arrows).toHaveCount(0);
	await moves.first().getByRole('button').hover();
	await expect(arrows).toHaveCount(1);

	// Out of book, the last name stays.
	await click(page, 'd1');
	await click(page, 'h5');
	await expect(panel.getByText(/^Out of book/)).toBeVisible();
	await expect(panel.getByRole('heading')).toHaveText('Sicilian Defense');

	await page.getByRole('tab', { name: 'Moves' }).click();
	await expect(page.locator('.notation .move')).toHaveCount(3);
	await page.getByRole('button', { name: 'Flip board' }).click();
	await expect(page.locator('.board .orientation-black')).toBeVisible();

	// A knight's arrow bends like its move on the flipped board too.
	await page.keyboard.press('ArrowLeft');
	await page.getByRole('tab', { name: 'Openings' }).click();
	await moves.filter({ hasText: '♘f3' }).getByRole('button').hover();
	await expect(arrows.locator('path')).toHaveAttribute('d', /^M[^L]+L[^L]+L[^L]+$/);
});

test('on a phone, opening moves are a row to swipe through and tap', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/tools/analysis');
	await page.getByRole('tab', { name: 'Openings' }).click();
	const list = page.getByRole('list', { name: 'Opening moves' });
	await expect(list.getByRole('listitem')).toHaveCount(20);
	await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
	const move = list.getByRole('button', { name: 'Van Geet Opening' });
	await expect(move).not.toBeInViewport();
	await move.scrollIntoViewIfNeeded();
	expect(await list.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
	await move.click();
	await expect(page.getByRole('heading', { name: 'Van Geet Opening' })).toBeVisible();
	await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBe(0);
	await page.getByRole('link', { name: 'Back to Tools' }).click();
	await expect(page).toHaveURL('/tools');
});
