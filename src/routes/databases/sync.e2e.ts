import { expect, test } from '@playwright/test';
import { createDatabase } from '../databases.helpers';

test('create a Chess.com database, sync newer games, and delete it', async ({ page }) => {
	const fan = `E2E-Fan-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { skip: ['bullet'] });

	// Blitz and rapid come in; Chess960 and bullet don't. Each is seen from the fan's side.
	await expect(page.getByRole('status')).toHaveText('3 new games.');
	await expect(page.getByText('Synced through Feb 2024')).toBeVisible();
	await expect(page).not.toHaveURL(/sync=/);
	const row = (opponent: string) => page.getByRole('row', { name: new RegExp(opponent) });
	await expect(row('alpha')).toContainText('White');
	await expect(row('beta')).toContainText('Black');
	await expect(page.getByRole('row', { name: /gamma|delta/ })).toHaveCount(0);

	// Sync fetches February again and everything since.
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByRole('status')).toHaveText('1 new game; 1 already here.');
	await expect(row('epsilon')).toBeVisible();
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByRole('status')).toHaveText('1 new game; 1 already here.');
	await expect(row('zeta')).toBeVisible();

	await page.getByLabel('Filter by opponent').fill('ALP');
	await page.getByLabel('Filter by opponent').press('Enter');
	await expect(page.getByRole('row')).toHaveCount(2);
	await expect(row('alpha')).toBeVisible();

	// A game opens inside its database, from the fan's side.
	await row('alpha').getByRole('link').click();
	await expect(page.getByRole('link', { name: fan })).toBeVisible();
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await expect(page.getByRole('link', { name: 'View on Chess.com' })).toHaveAttribute(
		'href',
		/chess\.com\/game\/live\/fake-/
	);
	await page.getByRole('link', { name: fan }).click();

	await page.goto('/databases');
	const card = page.getByRole('link', { name: new RegExp(`^${fan}\\b`) });
	await expect(card).toContainText('5 games');
	await card.click();
	await page.getByRole('button', { name: 'Delete database' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL(/\/databases$/);
	await expect(card).toHaveCount(0);
});

test('unknown players are reported before anything is created; rate limits when syncing', async ({
	page
}) => {
	await page.goto('/databases/new');
	await page.getByLabel('Chess.com username').fill('nobody-here');
	await page.getByRole('button', { name: 'Create and import' }).click();
	await expect(page.getByRole('alert')).toHaveText('Chess.com has no player called “nobody-here”.');
	await expect(page.getByLabel('Chess.com username')).toHaveValue('nobody-here');

	await page.getByLabel('Chess.com username').fill('slowpoke');
	await page.getByRole('button', { name: 'Create and import' }).click();
	await expect(page.getByRole('heading', { name: 'slowpoke', level: 1 })).toBeVisible();
	await expect(page.getByRole('alert')).toHaveText(
		'Chess.com is limiting requests right now. Try again in a minute.'
	);
	await page.getByRole('button', { name: 'Delete database' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL(/\/databases$/);
});
