import { expect, type Page } from '@playwright/test';

export const preset = (page: Page, name: string) =>
	page.getByRole('listitem', { name, exact: true });

/** Installs the engine from the Engines page, or waits while another run does. */
export async function install(page: Page, name: string) {
	await page.goto('/engines');
	const installed = preset(page, name).getByText('Installed', { exact: true });
	if (!(await installed.isVisible())) {
		await preset(page, name).getByRole('button', { name: 'Install' }).click();
		await expect(
			preset(page, name).getByRole('status').or(preset(page, name).getByRole('alert'))
		).toBeVisible();
	}
	await expect(async () => {
		await page.reload();
		await expect(installed).toBeVisible({ timeout: 500 });
	}).toPass();
}
