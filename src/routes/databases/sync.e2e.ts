import { expect, test } from '@playwright/test';
import { createDatabase, databaseSettings, newDatabase } from '../databases.helpers';

test('create a Chess.com database, sync newer games, and delete it', async ({ page }) => {
	const fan = `E2E-Fan-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan);

	// Every time control comes in; Chess960 doesn't. White is always on top.
	await expect(page.getByRole('status')).toHaveText('Synced just now');
	await expect(page.getByRole('img', { name: 'From Chess.com' })).toBeVisible();
	await expect(page.locator('tbody tr')).toHaveCount(4);
	await expect(page).not.toHaveURL(/sync=/);
	const row = (opponent: string) => page.getByRole('row', { name: new RegExp(opponent) });
	await expect(row('alpha').locator('.name')).toHaveText([fan, 'alpha']);
	await expect(row('beta').locator('.name')).toHaveText(['beta', fan]);
	await expect(page.getByRole('row', { name: /gamma/ })).toHaveCount(0);

	// A time control narrows the whole page, and stays from one view to the other.
	const time = page.getByLabel('Time control', { exact: true });
	await time.selectOption('Rapid');
	await expect(page.locator('tbody tr')).toHaveCount(1);
	await expect(row('beta')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Rating' })).toContainText('Rapid');
	const views = page.getByRole('navigation', { name: 'Views' });
	await views.getByRole('link', { name: 'Stats' }).click();
	await expect(page.getByLabel('Games the stats cover')).toBeVisible();
	await expect(time).toHaveValue('rapid');
	await expect(page.getByRole('region', { name: 'Activity' })).toContainText('in the last year');
	// Syncing and the settings are the overview's.
	await expect(page.getByRole('button', { name: 'Sync' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Database settings' })).toHaveCount(0);
	await views.getByRole('link', { name: 'Overview' }).click();
	await expect(page.locator('tbody tr')).toHaveCount(1);
	await time.selectOption('Any time control');
	await expect(page.locator('tbody tr')).toHaveCount(4);

	// Sync fetches February again and everything since.
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(row('epsilon')).toBeVisible();
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(row('zeta')).toBeVisible();

	// A game opens from the fan's side.
	await row('alpha').getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Game against alpha');
	await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
	await expect(page.getByRole('link', { name: 'View on Chess.com' })).toHaveAttribute(
		'href',
		/chess\.com\/game\/live\/fake-/
	);

	await page.goto('/databases');
	const link = page.getByRole('main').getByRole('link', { name: fan, exact: true });
	const listed = page
		.getByRole('row')
		.filter({ has: page.getByRole('link', { name: fan, exact: true }) });
	await expect(listed.getByRole('cell', { name: '6', exact: true })).toBeVisible();
	await link.click();
	await databaseSettings(page);
	await page.getByRole('button', { name: 'Delete database' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL(/\/databases$/);
	await expect(link).toHaveCount(0);
});

test('what one database is asked or says doesn’t carry over to the next', async ({ page }) => {
	const n = test.info().repeatEachIndex;
	await createDatabase(page, `E2E-Fan-one-${n}`, { until: '2024-01' });
	await createDatabase(page, `E2E-Fan-two-${n}`, { until: '2024-01' });
	await page.route('**/databases/*/sync', (r) => r.fulfill({ status: 500 }));
	await page.getByRole('button', { name: 'Sync' }).click();
	await expect(page.getByText('Something went wrong (500).')).toBeVisible();
	await databaseSettings(page);
	await page.getByRole('button', { name: 'Delete database' }).click();
	await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();

	await page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('link', { name: `E2E-Fan-one-${n}` })
		.click();
	await expect(page.getByRole('heading', { name: `E2E-Fan-one-${n}`, level: 1 })).toBeVisible();
	await databaseSettings(page);
	await expect(page.getByRole('button', { name: 'Delete database' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
	await expect(page.getByText('Something went wrong (500).')).toHaveCount(0);
});

test('unknown players are reported before anything is created; rate limits when syncing', async ({
	page
}) => {
	await newDatabase(page);
	await page.getByLabel('Chess.com username').fill('nobody-here');
	await page.getByRole('button', { name: 'Add database' }).click();
	await expect(page.getByRole('alert')).toHaveText('Chess.com has no player called “nobody-here”.');
	await expect(page.getByLabel('Chess.com username')).toHaveValue('nobody-here');

	await page.getByLabel('Chess.com username').fill('slowpoke');
	await page.getByRole('button', { name: 'Add database' }).click();
	await expect(page.getByRole('heading', { name: 'slowpoke', level: 1 })).toBeVisible();
	await expect(page.getByRole('alert')).toHaveText(
		'Last sync failed just now: Chess.com is limiting requests right now. Try again in a minute.'
	);
	await page.goto('/databases');
	await expect(page.getByRole('row', { name: /slowpoke/ })).toContainText('Failed');
	await page
		.getByRole('main')
		.getByRole('link', { name: /^slowpoke/ })
		.click();
	await databaseSettings(page);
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

	await databaseSettings(page);
	await page.getByLabel('Sync every hour').check();
	await expect(page.getByRole('row', { name: /epsilon/ })).toBeVisible();
	await expect(page.getByText(/Next at \d/)).toBeVisible();
	await page.reload();
	await expect(page.getByLabel('Sync every hour')).toBeChecked();
	await page.goto('/databases');
	await expect(
		page
			.getByRole('row')
			.filter({ has: page.getByRole('link', { name: fan, exact: true }) })
			.getByText('auto', { exact: true })
	).toBeVisible();

	const other = `E2E-Fan-auto2-${test.info().repeatEachIndex}`;
	await createDatabase(page, other, { auto: true });
	await expect(page.getByLabel('Sync every hour')).toBeChecked();
});

test('Home is about the databases marked as yours', async ({ page }) => {
	const fan = `E2E-Fan-Mine-${test.info().repeatEachIndex}`;
	await createDatabase(page, fan);
	await databaseSettings(page);
	const mine = page.getByRole('checkbox', { name: 'My Account' });
	// The first database made is taken to be yours, and tests share theirs.
	const saved = () => page.waitForResponse((r) => r.url().includes('?/mine') && r.ok());
	if (!(await mine.isChecked())) await Promise.all([saved(), mine.check()]);
	await page.reload();
	await databaseSettings(page);
	await expect(mine).toBeChecked();
	await page.goto('/');
	// The games are from 2024.
	await expect(page.getByRole('region', { name: 'Your week' })).toContainText(
		'No games in the last 7 days'
	);
	await expect(page.getByRole('region', { name: 'Which games are yours?' })).toHaveCount(0);
});
