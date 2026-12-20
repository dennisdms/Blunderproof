import { expect, type Page } from '@playwright/test';

export const preset = (page: Page, name: string) =>
	page.getByRole('listitem', { name, exact: true });

/** Installs the engine from the Engines page, or waits while another run does. */
export async function install(page: Page, name: string) {
	await page.goto('/settings');
	const installed = preset(page, name).getByText('Installed', { exact: true });
	const button = preset(page, name).getByRole('button', { name: 'Install' });
	// Another test may be installing it already; then there's no button and this waits for it.
	if (!(await installed.isVisible()) && (await button.isVisible())) {
		await button.click();
		await expect(
			preset(page, name).getByRole('status').or(preset(page, name).getByRole('alert'))
		).toBeVisible();
	}
	await expect(async () => {
		await page.reload();
		await expect(installed).toBeVisible({ timeout: 500 });
	}).toPass();
}
