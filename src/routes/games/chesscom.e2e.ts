import { expect, test } from '@playwright/test';

test('import a Chess.com player’s games, then sync newer ones', async ({ page }) => {
	// Repeated runs share the server, so each imports its own player and lists only their games.
	const fan = `E2E-Fan-${test.info().repeatEachIndex}`;
	await page.goto(`/games?show=all&player=${fan}`);
	await page.getByLabel('Chess.com username').fill(fan);
	await page.getByLabel('This is me').check();
	await page.getByLabel('bullet').uncheck();
	await page.getByLabel('From').fill('2024-01');
	await page.getByLabel('to', { exact: true }).fill('2024-02');
	await page.getByRole('button', { name: 'Import games' }).click();

	// Blitz and rapid come in; Chess960 and bullet don't.
	await expect(page.getByRole('status')).toHaveText(`Imported 2 new games for ${fan}.`);
	await expect(page.getByRole('row', { name: /alpha/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /beta/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /gamma|delta/ })).toHaveCount(0);
	const player = page.getByRole('listitem').filter({ hasText: fan });
	await expect(player).toContainText('you');
	await expect(player).toContainText('Through Feb 2024');

	// Sync fetches February again and everything since.
	await page.getByRole('button', { name: `Sync ${fan}` }).click();
	await expect(page.getByRole('status')).toHaveText(
		`Imported 1 new game for ${fan}; 1 already here.`
	);
	await expect(page.getByRole('row', { name: /epsilon/ })).toBeVisible();
	await page.getByRole('button', { name: `Sync ${fan}` }).click();
	await expect(page.getByRole('status')).toHaveText(
		`Imported 1 new game for ${fan}; 1 already here.`
	);
	await expect(page.getByRole('row', { name: /zeta/ })).toBeVisible();

	// Yours, so seen from your side, with clock times kept and a link back.
	await page.getByRole('row', { name: /beta/ }).getByRole('link').click();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
	await expect(page.getByRole('link', { name: 'View on Chess.com' })).toHaveAttribute(
		'href',
		/chess\.com\/game\/live\/fake-/
	);
});

test('unknown players and rate limits are reported', async ({ page }) => {
	await page.goto('/games?show=all');
	await page.getByLabel('Chess.com username').fill('slowpoke');
	await page.getByRole('button', { name: 'Import games' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		'Chess.com is limiting requests right now. Try again in a minute.'
	);
	await page.getByLabel('Chess.com username').fill('nobody-here');
	await page.getByRole('button', { name: 'Import games' }).click();
	await expect(page.getByRole('alert')).toHaveText('Chess.com has no player called “nobody-here”.');
	await expect(page.getByRole('listitem').filter({ hasText: 'nobody-here' })).toHaveCount(0);
});
