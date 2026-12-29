import { expect, type Page } from '@playwright/test';

/** Goes to New database and picks Chess.com, for the rest of the form. */
export async function newDatabase(page: Page) {
	await page.goto('/databases');
	await page.getByRole('link', { name: 'New database' }).click();
	await page.getByRole('radio', { name: 'Chess.com' }).check({ force: true });
	await expect(page.getByLabel('Chess.com username')).toBeVisible();
}

/**
 * Creates a Chess.com database from the stand-in API (tests/fixtures/fake-chesscom) and waits for
 * its first import, of the games up to `until`: a sync brings in the later ones. `analyse` and
 * `inbox` name the engine for them. Repeated runs share the server, so each passes its own
 * `username`.
 */
export async function createDatabase(
	page: Page,
	username: string,
	{
		until = '2024-02',
		auto = false,
		analyse,
		inbox
	}: { until?: string; auto?: boolean; analyse?: string; inbox?: string } = {}
) {
	await page.request.post(`http://localhost:4175/until/${username}/${until}`);
	await newDatabase(page);
	await page.getByLabel('Chess.com username').fill(username);
	// Off unless asked for, so an hourly sync can't change what a test sees.
	await page.getByLabel('Sync every hour').setChecked(auto);
	// There only with an engine installed, which other tests decide.
	const analysing = page.getByLabel('Analyse new games');
	const engine = analyse ?? inbox;
	if (engine || (await analysing.count())) {
		await analysing.setChecked(!!engine);
		await page.getByLabel('Add to Inbox').setChecked(!!inbox);
	}
	if (engine) await page.getByLabel('Engine for new games').selectOption({ label: engine });
	await page.getByRole('button', { name: 'Add database' }).click();
	await expect(page.getByRole('heading', { name: username, level: 1 })).toBeVisible();
	await expect(page.getByRole('status').or(page.getByRole('alert'))).toContainText(
		/^\s*Synced|failed/
	);
}

/** Opens a database's settings, under the gear. */
export async function databaseSettings(page: Page) {
	await page.getByRole('button', { name: 'Database settings' }).click();
	await expect(page.getByRole('dialog', { name: 'Database settings' })).toBeVisible();
}

/** Opens the Analysis tab with analysis on. */
export async function analysisOn(page: Page) {
	await page.getByRole('tab', { name: 'Analysis' }).click();
	const toggle = page.getByRole('switch', { name: 'Analysis' });
	if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
}
