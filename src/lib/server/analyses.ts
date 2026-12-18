import { and, asc, eq, inArray } from 'drizzle-orm';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { replay } from '../games';
import type { PositionEval } from '../review';
import { parseInfo } from '../uci';
import type { Db } from './db/open';
import { analysis, game, type AnalysisRow } from './db/schema';
import { MAX_SESSIONS, Session, sessions, type Engine, type EngineOptions } from './engines';

/*
 * Whole-game analysis on the server: one game at a time, queued, each position searched to the
 * set depth by the engine picked. Evals are saved as they come, so progress survives a reload
 * and a restart picks up where it stopped.
 */

const WAIT_FOR_SLOT_MS = 2000;

export interface AnalysisSetup {
	/** Finds an installed search engine by id. */
	engine: (id: string) => Engine | undefined;
	options: Omit<EngineOptions, 'depth' | 'lines'>;
}

const queue: number[] = [];
let working = false;
/** The analysis running now and how to stop it. */
let current: { id: number; stop: () => void } | undefined;

export const listAnalyses = (db: Db, gameId: string): AnalysisRow[] =>
	db
		.select()
		.from(analysis)
		.where(eq(analysis.gameId, gameId))
		.orderBy(asc(analysis.createdAt))
		.all();

/** Queues a game for analysis with an engine, replacing an earlier analysis with that engine. */
export function startAnalysis(
	db: Db,
	setup: AnalysisSetup,
	gameId: string,
	engine: { id: string; name: string },
	depth: number
): AnalysisRow {
	cancelAnalysis(db, gameId, engine.id);
	const row = db
		.insert(analysis)
		.values({
			gameId,
			engineId: engine.id,
			engineName: engine.name,
			depth,
			status: 'queued'
		})
		.returning()
		.get();
	queue.push(row.id);
	void work(db, setup);
	return row;
}

/** Stops and forgets a game's analysis with an engine. */
export function cancelAnalysis(db: Db, gameId: string, engineId: string) {
	const row = db
		.delete(analysis)
		.where(and(eq(analysis.gameId, gameId), eq(analysis.engineId, engineId)))
		.returning()
		.get();
	if (row && current?.id === row.id) current.stop();
}

/** Queues analyses that were waiting or running when the server stopped. */
export function resumeAnalyses(db: Db, setup: AnalysisSetup) {
	const waiting = db
		.select({ id: analysis.id })
		.from(analysis)
		.where(inArray(analysis.status, ['queued', 'running']))
		.orderBy(asc(analysis.createdAt))
		.all();
	queue.push(...waiting.map((w) => w.id).filter((id) => !queue.includes(id)));
	void work(db, setup);
}

async function work(db: Db, setup: AnalysisSetup) {
	if (working) return;
	working = true;
	try {
		for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
			await analyse(db, setup, id);
		}
	} finally {
		working = false;
	}
}

const getRow = (db: Db, id: number) => db.select().from(analysis).where(eq(analysis.id, id)).get();

async function analyse(db: Db, setup: AnalysisSetup, id: number) {
	const fail = (error: string) =>
		db.update(analysis).set({ status: 'failed', error }).where(eq(analysis.id, id)).run();
	let row = getRow(db, id);
	if (!row || row.status === 'done' || row.status === 'failed') return;
	const played = db.select({ moves: game.moves }).from(game).where(eq(game.id, row.gameId)).get();
	const engine = setup.engine(row.engineId);
	if (!played) return;
	if (!engine) return fail('That engine isn’t installed any more.');

	// Wait for a free engine slot; the analysis may be cancelled meanwhile.
	while (sessions.size >= MAX_SESSIONS) {
		await new Promise((r) => setTimeout(r, WAIT_FOR_SLOT_MS));
		if (!getRow(db, id)) return;
	}
	row = getRow(db, id);
	if (!row) return;
	db.update(analysis).set({ status: 'running' }).where(eq(analysis.id, id)).run();

	const { fens } = replay(played.moves);
	const evals: PositionEval[] = row.evals.slice(0, fens.length);
	const runner = new Runner(engine, { ...setup.options, depth: row.depth, lines: 1 });
	let stopped = false;
	current = {
		id,
		stop: () => {
			stopped = true;
			runner.close();
		}
	};
	try {
		await runner.ready;
		for (let i = evals.length; i < fens.length && !stopped; i++) {
			const pos = Chess.fromSetup(parseFen(fens[i]).unwrap()).unwrap();
			if (pos.isEnd()) {
				evals.push({ end: pos.outcome()?.winner ?? 'draw' });
			} else {
				const lines = await runner.search(fens[i]);
				const best = lines
					.map((l) => parseInfo(l, pos.turn))
					.filter((l) => l?.rank === 1)
					.at(-1);
				evals.push(best ? { score: best.score, pv: best.pv, depth: best.depth } : {});
			}
			if (!stopped) db.update(analysis).set({ evals }).where(eq(analysis.id, id)).run();
		}
		if (!stopped) db.update(analysis).set({ status: 'done' }).where(eq(analysis.id, id)).run();
	} catch (e) {
		if (!stopped) fail((e as Error).message);
	} finally {
		current = undefined;
		runner.close();
	}
}

/** An engine session searching one position at a time, answering with its output for it. */
class Runner {
	ready: Promise<void>;
	#session: Session;
	#lines: string[] = [];
	#done: ((lines: string[]) => void) | undefined;
	#failed: ((e: Error) => void) | undefined;

	constructor(engine: Engine, options: EngineOptions) {
		let ready!: () => void;
		let failed!: (e: Error) => void;
		this.ready = new Promise((res, rej) => {
			ready = res;
			failed = rej;
		});
		this.#failed = failed;
		this.#session = new Session(
			engine,
			options,
			(e) => {
				if (e.type === 'ready') ready();
				else if (e.type === 'info') this.#lines.push(e.line);
				else if (e.type === 'done') {
					const lines = this.#lines;
					this.#lines = [];
					this.#done?.(lines);
				} else this.#failed?.(new Error(e.error));
			},
			() => {
				sessions.delete(this.#session.id);
				this.#failed?.(new Error('The engine stopped.'));
			}
		);
		sessions.set(this.#session.id, this.#session);
	}

	search(fen: string): Promise<string[]> {
		return new Promise((resolve, reject) => {
			this.#done = resolve;
			this.#failed = reject;
			this.#session.analyse(fen);
		});
	}

	close() {
		this.#session.close();
	}
}
