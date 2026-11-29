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

function center(box: { x: number; y: number; width: number }, square: string) {
	const size = box.width / 8;
	const file = square.charCodeAt(0) - 97;
	const rank = Number(square[1]) - 1;
	return [box.x + (file + 0.5) * size, box.y + (7 - rank + 0.5) * size] as const;
}

/** Right-drags from `from` to `to` (or right-clicks `from`) on a board shown from White's side. */
export async function draw(page: Page, from: string, to = from, modifier?: 'Shift' | 'Alt') {
	const box = (await page.locator('cg-board').boundingBox())!;
	if (modifier) await page.keyboard.down(modifier);
	await page.mouse.move(...center(box, from));
	await page.mouse.down({ button: 'right' });
	await page.mouse.move(...center(box, to), { steps: 5 });
	await page.mouse.up({ button: 'right' });
	if (modifier) await page.keyboard.up(modifier);
}
