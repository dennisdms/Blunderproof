import { expect, test } from '@playwright/test';
import { createDatabase } from '../databases.helpers';

test('create a Chess.com database, sync newer games, and delete it', async ({ page }) => {
	const fan = `E2E-Fan-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { skip: ['bullet'] });

	// Blitz and rapid come in; Chess960 and bullet don't. White is always on top.
	await expect(page.getByRole('status')).toHaveText('3 new games.');
	await expect(page.getByText(/Through Feb 2024, synced just now/)).toBeVisible();
	await expect(page).not.toHaveURL(/sync=/);
	const row = (opponent: string) => page.getByRole('row', { name: new RegExp(opponent) });
	await expect(row('alpha').locator('.name')).toHaveText([fan, 'alpha']);
	await expect(row('beta').locator('.name')).toHaveText(['beta', fan]);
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

	// A game opens from the fan's side.
	await row('alpha').getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Game against alpha');
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await expect(page.getByRole('link', { name: 'View on Chess.com' })).toHaveAttribute(
		'href',
		/chess\.com\/game\/live\/fake-/
	);

	await page.goto('/databases');
	const card = page.getByRole('main').getByRole('link', { name: new RegExp(`^${fan}\\b`) });
	await expect(card).toContainText('5 games');
	await card.click();
	await page.getByRole('button', { name: 'Delete database' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL(/\/databases$/);
	await expect(card).toHaveCount(0);
});

test('what one database is asked or says doesn’t carry over to the next', async ({ page }) => {
	const n = test.info().repeatEachIndex;
	await createDatabase(page, `E2E-Fan-one-${n}`, { until: '2024-01' });
	await createDatabase(page, `E2E-Fan-two-${n}`, { until: '2024-01' });
	await page.route('**/databases/*/sync', (r) => r.fulfill({ status: 500 }));
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByText('Something went wrong (500).')).toBeVisible();
	await page.getByRole('button', { name: 'Delete database' }).click();
	await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();

	await page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('link', { name: `E2E-Fan-one-${n}` })
		.click();
	await expect(page.getByRole('heading', { name: `E2E-Fan-one-${n}`, level: 1 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete database' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
	await expect(page.getByText('Something went wrong (500).')).toHaveCount(0);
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
		'Last sync failed just now: Chess.com is limiting requests right now. Try again in a minute.'
	);
	await page.goto('/databases');
	await expect(page.getByRole('main').getByRole('link', { name: /^slowpoke/ })).toContainText(
		'sync failed'
	);
	await page
		.getByRole('main')
		.getByRole('link', { name: /^slowpoke/ })
		.click();
	await page.getByRole('button', { name: 'Delete database' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL(/\/databases$/);
});

test('turning on automatic sync syncs right away, and new databases can sync automatically', async ({
	page
}) => {
	const fan = `E2E-Fan-auto-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan, { until: '2024-01' });
	await expect(page.getByRole('row', { name: /alpha/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /epsilon/ })).toHaveCount(0);

	await page.getByLabel('Sync automatically').check();
	await expect(page.getByRole('row', { name: /epsilon/ })).toBeVisible();
	await expect(page.getByText(/next \d/)).toBeVisible();
	await page.reload();
	await expect(page.getByLabel('Sync automatically')).toBeChecked();
	await page.goto('/databases');
	await expect(
		page.getByRole('main').getByRole('link', { name: new RegExp(`^${fan}\\b`) })
	).toContainText('auto');

	const other = `E2E-Fan-auto2-${test.info().repeatEachIndex}`;
	await createDatabase(page, other, { auto: true });
	await expect(page.getByLabel('Sync automatically')).toBeChecked();
});
