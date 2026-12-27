import { expect, type Page } from '@playwright/test';

/**
 * Creates a Chess.com database from the stand-in API (tests/fixtures/fake-chesscom) and waits for
 * its first import. Repeated runs share the server, so each passes its own `username`.
 */
export async function createDatabase(
	page: Page,
	username: string,
	{
		skip = [] as string[],
		since = '2024-01',
		until = '2024-02',
		auto = false,
		keepForm = false
	} = {}
) {
	// `keepForm` fills in the New database form already open, with other choices made on it.
	if (!keepForm) {
		await page.goto('/databases');
		await page.getByRole('link', { name: 'New database' }).click();
	}
	await page.getByLabel('Chess.com username').fill(username);
	for (const c of skip) await page.getByLabel(c).uncheck();
	await page.getByLabel('From').fill(since);
	await page.getByLabel('to', { exact: true }).fill(until);
	// Off unless asked for, so an hourly sync can't change what a test sees.
	await page.getByLabel('Sync every hour').setChecked(auto);
	await page.getByRole('button', { name: 'Create and import' }).click();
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
