import { describe, expect, it } from 'vitest';
import { pull, settled, type Body } from './glide';

const away = (): Body => ({ x: 4, y: 0, vx: 0, vy: 0 });

describe('pull', () => {
	it('speeds up, swings slightly past the square and settles on it quickly', () => {
		const body = away();
		const xs: number[] = [];
		let ms = 0;
		for (; !settled(body) && ms < 1000; ms += 10) {
			pull(body, 10);
			xs.push(body.x);
		}
		expect(xs[1] - xs[2]).toBeGreaterThan(4 - xs[0]);
		expect(Math.min(...xs)).toBeLessThan(0);
		expect(Math.min(...xs)).toBeGreaterThan(-0.2);
		expect(ms).toBeLessThan(450);
	});

	it('comes out about the same at any frame rate', () => {
		const slow = away();
		const fast = away();
		for (let i = 0; i < 3; i++) pull(slow, 32);
		for (let i = 0; i < 12; i++) pull(fast, 8);
		expect(slow.x).toBeCloseTo(fast.x, 5);
	});
});
