import type { Api } from 'chessground/api';
import type { Key, Piece } from 'chessground/types';

/** How fast pieces are pulled to their squares, and how little they swing past (1: not at all). */
const PULL = 28;
const DAMPING = 0.78;

/** A piece on its way: how far it still is from its square, in squares, and its speed per second. */
export interface Body {
	x: number;
	y: number;
	vx: number;
	vy: number;
}

/** Moves a body on by `ms` as if a spring pulled it to its square. */
export function pull(body: Body, ms: number) {
	// In small steps, to come out the same at any frame rate.
	const count = Math.ceil(ms / 2);
	const dt = ms / count / 1000;
	for (let i = 0; i < count; i++) {
		body.vx -= (PULL * PULL * body.x + 2 * DAMPING * PULL * body.vx) * dt;
		body.vy -= (PULL * PULL * body.y + 2 * DAMPING * PULL * body.vy) * dt;
		body.x += body.vx * dt;
		body.y += body.vy * dt;
	}
}

export const settled = ({ x, y, vx, vy }: Body) =>
	Math.hypot(x, y) < 0.004 && Math.hypot(vx, vy) < 0.1;

const keyAt = (x: number, y: number) => `${'abcdefgh'[x]}${y + 1}` as Key;

/**
 * Plays positions on a board in quick succession, with the pieces on springs. chessground's own
 * animation starts over with each position; here a move starts while the last ones are still
 * arriving, and a piece that moves again keeps its speed.
 */
export class Glide {
	#cg: Api;
	#bodies = new Map<Key, Body & { piece: Piece }>();
	/** Captured pieces, there until the piece that took them arrives. */
	#taken = new Map<Key, Piece>();
	#frame = 0;

	constructor(cg: Api) {
		this.#cg = cg;
	}

	/** Shows each of `steps`, which set a position, `each` ms apart; then `onend` once all is still. */
	start(steps: (() => void)[], each: number, onend: () => void) {
		cancelAnimationFrame(this.#frame);
		const start = performance.now();
		let last = start;
		let shown = 0;
		const frame = () => {
			const now = performance.now();
			// A tab that was in the background has nothing left to show.
			const passed = Math.min(1000, now - last);
			last = now;
			if (passed > 0) {
				for (const [key, body] of this.#bodies) {
					pull(body, passed);
					if (settled(body)) this.#bodies.delete(key);
				}
			}
			const before = shown;
			while (shown < steps.length && now - start >= shown * each) this.#show(steps[shown++]);
			if (shown === steps.length && this.#bodies.size === 0) {
				this.stop();
				onend();
				return;
			}
			this.#place();
			// Arrows only change with the first and last position.
			const arrows = shown > before && (before === 0 || shown === steps.length);
			this.#cg.state.dom.redrawNow(!arrows);
			this.#frame = requestAnimationFrame(frame);
		};
		frame();
	}

	/** Leaves every piece on its square. */
	stop() {
		cancelAnimationFrame(this.#frame);
		this.#bodies.clear();
		this.#taken.clear();
		this.#cg.state.animation.current = undefined;
	}

	/** Hands chessground where the pieces are, as an animation that doesn't advance by itself. */
	#place() {
		for (const key of this.#taken.keys()) if (!this.#bodies.has(key)) this.#taken.delete(key);
		this.#cg.state.animation.current = {
			start: 1,
			frequency: 0,
			plan: {
				anims: new Map([...this.#bodies].map(([key, { x, y }]) => [key, [x, y, x, y]])),
				fadings: new Map(this.#taken)
			}
		};
	}

	#show(step: () => void) {
		const { state } = this.#cg;
		// With an animation already there, chessground only plans the new one: which piece went where.
		this.#place();
		const idle = state.animation.current;
		step();
		const plan = state.animation.current;
		if (!plan || plan === idle) return;

		const old = new Map(this.#bodies);
		this.#bodies.clear();
		for (const [key, body] of old) {
			const piece = state.pieces.get(key);
			if (piece?.role === body.piece.role && piece.color === body.piece.color)
				this.#bodies.set(key, body);
		}
		for (const [key, [dx, dy]] of plan.plan.anims) {
			const from = old.get(keyAt(key.charCodeAt(0) - 97 + dx, Number(key[1]) - 1 + dy));
			this.#bodies.set(key, {
				x: dx + (from?.x ?? 0),
				y: dy + (from?.y ?? 0),
				vx: from?.vx ?? 0,
				vy: from?.vy ?? 0,
				piece: state.pieces.get(key)!
			});
		}
		for (const [key, piece] of plan.plan.fadings) this.#taken.set(key, piece);
	}
}
