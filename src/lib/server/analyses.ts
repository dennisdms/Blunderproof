import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { replay } from '../games';
import { gameAccuracy, type PositionEval } from '../review';
import { parseInfo } from '../uci';
import type { Db } from './db/open';
import { analysis, database, databaseGame, game, type AnalysisRow } from './db/schema';
import { MAX_SESSIONS, Session, sessions, type Engine, type EngineOptions } from './engines';
import { addToInbox } from './reviews';

/*
 * Whole-game analysis on the server: one game at a time, queued, each position searched to the
 * set depth by the engine picked. Analyses asked for by hand go ahead of those a database asked
 * for when it synced new games; otherwise first come, first served. Evals are saved as they
 * come, so progress survives a reload and a restart picks up where it stopped.
 */

const WAIT_FOR_SLOT_MS = 2000;

export interface AnalysisSetup {
	/** Finds an installed search engine by id. */
	engine: (id: string) => Engine | undefined;
	options: Omit<EngineOptions, 'depth' | 'lines'>;
}

/** Waiting analyses, by hand and automatic, each first come, first served. */
const queue = { manual: [] as number[], auto: [] as number[] };
let working = false;
const next = () => queue.manual.shift() ?? queue.auto.shift();
const unqueue = (ids: number[]) => {
	queue.manual = queue.manual.filter((id) => !ids.includes(id));
	queue.auto = queue.auto.filter((id) => !ids.includes(id));
};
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
	queue.manual.push(row.id);
	void work(db, setup);
	return row;
}

/**
 * Queues games a database's sync added, newest first, unless they're analysed or queued with
 * the engine already.
 */
export function queueAutomatic(
	db: Db,
	setup: AnalysisSetup,
	databaseId: string,
	gameIds: string[],
	engine: { id: string; name: string },
	depth: number
) {
	const games = db
		.select({ id: game.id })
		.from(game)
		.where(inArray(game.id, gameIds))
		.orderBy(desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`))
		.all();
	for (const g of games) {
		const row = db
			.insert(analysis)
			.values({
				gameId: g.id,
				engineId: engine.id,
				engineName: engine.name,
				depth,
				status: 'queued',
				manual: false,
				databaseId
			})
			.onConflictDoNothing()
			.returning()
			.get();
		if (row) queue.auto.push(row.id);
	}
	void work(db, setup);
}

/** Drops the analyses a database queued that haven't started; the one running finishes. */
export function dropAutomatic(db: Db, databaseId: string) {
	const dropped = db
		.delete(analysis)
		.where(
			and(
				eq(analysis.databaseId, databaseId),
				eq(analysis.manual, false),
				eq(analysis.status, 'queued')
			)
		)
		.returning({ id: analysis.id })
		.all();
	unqueue(dropped.map((d) => d.id));
}

/** Stops and forgets a game's analysis with an engine. */
export function cancelAnalysis(db: Db, gameId: string, engineId: string) {
	const row = db
		.delete(analysis)
		.where(and(eq(analysis.gameId, gameId), eq(analysis.engineId, engineId)))
		.returning()
		.get();
	if (row) unqueue([row.id]);
	if (row && current?.id === row.id) current.stop();
}

/** Queues analyses that were waiting or running when the server stopped. */
export function resumeAnalyses(db: Db, setup: AnalysisSetup) {
	const waiting = db
		.select({ id: analysis.id, manual: analysis.manual })
		.from(analysis)
		.where(inArray(analysis.status, ['queued', 'running']))
		.orderBy(asc(analysis.createdAt))
		.all();
	for (const w of waiting) {
		const list = w.manual ? queue.manual : queue.auto;
		if (!list.includes(w.id)) list.push(w.id);
	}
	// Analyses finished before accuracy was kept with them.
	for (const row of db
		.select()
		.from(analysis)
		.where(and(eq(analysis.status, 'done'), isNull(analysis.accuracyWhite)))
		.all()) {
		db.update(analysis).set(accuracyOf(row.evals)).where(eq(analysis.id, row.id)).run();
	}
	void work(db, setup);
}

async function work(db: Db, setup: AnalysisSetup) {
	if (working) return;
	working = true;
	try {
		for (let id = next(); id !== undefined; id = next()) {
			await analyse(db, setup, id);
		}
	} finally {
		working = false;
	}
}

function accuracyOf(evals: PositionEval[]) {
	const a = gameAccuracy(evals);
	return { accuracyWhite: a?.white ?? null, accuracyBlack: a?.black ?? null };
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
		if (!stopped) {
			db.update(analysis)
				.set({ status: 'done', ...accuracyOf(evals) })
				.where(eq(analysis.id, id))
				.run();
			// A game a sync brought in goes to Review.
			if (row.databaseId) addToInbox(db, row.gameId, row.databaseId, row.engineId, evals);
		}
	} catch (e) {
		if (!stopped) fail((e as Error).message);
	} finally {
		current = undefined;
		runner.close();
	}
}

/**
 * One position searched to `depth` with an installed engine: what it makes of it, from White's
 * side, and its best line. Waits a while for a free engine slot.
 */
export async function evaluate(
	setup: AnalysisSetup,
	engineId: string,
	fen: string,
	depth: number
): Promise<PositionEval> {
	const engine = setup.engine(engineId);
	if (!engine) throw new Error('That engine isn’t installed any more.');
	const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
	if (pos.isEnd()) return { end: pos.outcome()?.winner ?? 'draw' };
	for (let tries = 0; sessions.size >= MAX_SESSIONS; tries++) {
		if (tries >= 10) throw new Error('The server’s engines are all busy. Try again shortly.');
		await new Promise((r) => setTimeout(r, WAIT_FOR_SLOT_MS / 2));
	}
	const runner = new Runner(engine, { ...setup.options, depth, lines: 1 });
	try {
		await runner.ready;
		const best = (await runner.search(fen))
			.map((l) => parseInfo(l, pos.turn))
			.filter((l) => l?.rank === 1)
			.at(-1);
		return best ? { score: best.score, pv: best.pv, depth: best.depth } : {};
	} finally {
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

/**
 * The analysis running and those waiting, in the order they'll run, with what the Queue page
 * shows of each: the game's players, a database it's in, the engine, and progress.
 */
export function analysisQueue(db: Db) {
	const order = [...(current ? [current.id] : []), ...queue.manual, ...queue.auto];
	if (order.length === 0) return [];
	const rows = db
		.select({
			id: analysis.id,
			manual: analysis.manual,
			engineName: analysis.engineName,
			evals: sql<number>`json_array_length(${analysis.evals})`,
			gameId: game.id,
			white: game.white,
			black: game.black,
			moves: sql<number>`json_array_length(${game.moves})`,
			databaseId: database.id,
			databaseName: database.name
		})
		.from(analysis)
		.innerJoin(game, eq(game.id, analysis.gameId))
		.leftJoin(database, eq(database.id, analysis.databaseId))
		.where(inArray(analysis.id, order))
		.all();
	// Analyses asked for by hand open the game in a database that has it.
	const homes = new Map(
		db
			.select({ gameId: databaseGame.gameId, id: database.id, name: database.name })
			.from(databaseGame)
			.innerJoin(database, eq(database.id, databaseGame.databaseId))
			.where(
				inArray(
					databaseGame.gameId,
					rows.filter((r) => !r.databaseId).map((r) => r.gameId)
				)
			)
			.all()
			.map((h) => [h.gameId, h])
	);
	for (const r of rows) {
		const home = r.databaseId ? undefined : homes.get(r.gameId);
		if (home) Object.assign(r, { databaseId: home.id, databaseName: home.name });
	}
	const byId = new Map(rows.map((r) => [r.id, r]));
	const waiting = order.filter((id) => id !== current?.id);
	return order.flatMap((id) => {
		const r = byId.get(id);
		return r
			? [
					{
						...r,
						running: id === current?.id,
						/** Where it is in line among those waiting, from 1; 0 while running. */
						place: waiting.indexOf(id) + 1,
						analysed: Math.max(0, r.evals - 1)
					}
				]
			: [];
	});
}

/** How many analyses are running or waiting. */
export const queuedCount = () => (current ? 1 : 0) + queue.manual.length + queue.auto.length;

/** Removes a waiting analysis; the one running isn't affected. */
export function removeQueued(db: Db, id: number) {
	if (current?.id === id) return;
	db.delete(analysis)
		.where(and(eq(analysis.id, id), eq(analysis.status, 'queued')))
		.run();
	unqueue([id]);
}

/** Removes every waiting analysis; the one running finishes. */
export function clearQueued(db: Db) {
	const ids = [...queue.manual, ...queue.auto];
	if (ids.length) {
		db.delete(analysis)
			.where(and(inArray(analysis.id, ids), eq(analysis.status, 'queued')))
			.run();
	}
	unqueue(ids);
}
