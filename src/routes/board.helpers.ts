import type { Page } from '@playwright/test';

/** Clicks a square on a board shown from `orientation`'s side. */
export async function click(page: Page, square: string, orientation: 'white' | 'black' = 'white') {
	const box = (await page.locator('cg-board').boundingBox())!;
	const file = square.charCodeAt(0) - 97;
	const rank = Number(square[1]) - 1;
	const col = orientation === 'white' ? file : 7 - file;
	const row = orientation === 'white' ? 7 - rank : rank;
	const size = box.width / 8;
	await page.mouse.click(box.x + (col + 0.5) * size, box.y + (row + 0.5) * size);
}
