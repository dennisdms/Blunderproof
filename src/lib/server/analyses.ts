import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { replay } from '../games';
import { gameAccuracy, whiteWin, type PositionEval } from '../review';
import { prepareLines, TOP_LINES, type Search } from '../targets';
import { parseInfo } from '../uci';
import type { Db } from './db/open';
import { analysis, database, databaseGame, game, type AnalysisRow } from './db/schema';
import { MAX_SESSIONS, Session, sessions, type Engine, type EngineOptions } from './engines';
import { ready, reviewsToPrepare } from './reviews';

/*
 * Whole-game analysis on the server: one game at a time, queued, each position searched to the
 * set depth by the engine picked. Analyses asked for by hand go ahead of those a database asked
 * for when it synced new games; otherwise first come, first served. Evals are saved as they
 * come, so progress survives a reload and a restart picks up where it stopped.
 *
 * Between analyses, reviews whose game is analysed are prepared: each critical moment's top
 * lines are searched up front, so reviewing it doesn't wait on the engine.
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
/** The review being prepared: its game, engine, and how many of its moments are done. */
let preparing: { gameId: string; engineId: string; done: number; total: number } | undefined;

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
		for (;;) {
			const [review] = reviewsToPrepare(db);
			if (review) {
				await prepare(db, setup, review);
				continue;
			}
			const id = next();
			if (id === undefined) break;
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
		}
	} catch (e) {
		if (!stopped) fail((e as Error).message);
	} finally {
		current = undefined;
		runner.close();
	}
}

/** Prepares any reviews waiting on analyses that are done, e.g. one asked for an analysed game. */
export const prepareReviews = (db: Db, setup: AnalysisSetup) => void work(db, setup);

/**
 * Works out a review's moments' top lines and puts it in the inbox. Without its engine, the
 * moments go in without lines, to be checked as you play.
 */
async function prepare(
	db: Db,
	setup: AnalysisSetup,
	r: ReturnType<typeof reviewsToPrepare>[number]
) {
	const engine = setup.engine(r.engineId);
	if (!engine || r.targets.length === 0) {
		return ready(
			db,
			r.id,
			r.targets.map((t) => ({ ...t, lines: null }))
		);
	}
	while (sessions.size >= MAX_SESSIONS)
		await new Promise((res) => setTimeout(res, WAIT_FOR_SLOT_MS));
	const { fens } = replay(r.moves);
	const runner = new Runner(engine, { ...setup.options, depth: r.depth, lines: TOP_LINES });
	const search: Search = async (fen) => {
		const turn = parseFen(fen).unwrap().turn;
		const best = new Map<number, ReturnType<typeof parseInfo>>();
		for (const line of await runner.search(fen)) {
			const l = parseInfo(line, turn);
			if (l) best.set(l.rank, l);
		}
		return [...best.entries()]
			.sort(([a], [b]) => a - b)
			.map(([, l]) => ({ pv: l!.pv, win: whiteWin({ score: l!.score })! }));
	};
	preparing = { gameId: r.gameId, engineId: r.engineId, done: 0, total: r.targets.length };
	try {
		await runner.ready;
		const targets = [];
		for (const t of r.targets) {
			const after = t.kind === 'mistake' ? fens[t.ply] : undefined;
			targets.push({ ...t, lines: await prepareLines(fens[t.ply - 1], after, search) });
			preparing.done++;
		}
		ready(db, r.id, targets);
	} catch {
		// The engine failed: the moments go in without lines, to be checked as you play.
		ready(
			db,
			r.id,
			r.targets.map((t) => ({ ...t, lines: null }))
		);
	} finally {
		preparing = undefined;
		runner.close();
	}
}

/** A live check's engine stays running this long after its last search. */
const WARM_MS = 60_000;

/** Engines kept running for live checks, by engine and depth, each searching one position at a time. */
const warm = new Map<
	string,
	{ runner: Runner; turn: Promise<unknown>; timer?: ReturnType<typeof setTimeout> }
>();

/**
 * One position searched to `depth` with an installed engine: what it makes of it, from White's
 * side, and its best line. The engine is kept running a while for the next one, as a review
 * asks for one move after another.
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
	const key = `${engineId}@${depth}`;
	let w = warm.get(key);
	if (!w) {
		for (let tries = 0; sessions.size >= MAX_SESSIONS; tries++) {
			if (tries >= 10) throw new Error('The server’s engines are all busy. Try again shortly.');
			await new Promise((r) => setTimeout(r, WAIT_FOR_SLOT_MS / 2));
		}
		const runner = new Runner(engine, { ...setup.options, depth, lines: 1 });
		w = { runner, turn: runner.ready };
		warm.set(key, w);
	}
	const entry = w;
	clearTimeout(entry.timer);
	const search = entry.turn.then(() => entry.runner.search(fen));
	entry.turn = search.catch(() => {});
	try {
		const best = (await search)
			.map((l) => parseInfo(l, pos.turn))
			.filter((l) => l?.rank === 1)
			.at(-1);
		return best ? { score: best.score, pv: best.pv, depth: best.depth } : {};
	} catch (e) {
		// A failed engine isn't kept.
		if (warm.get(key) === entry) warm.delete(key);
		entry.runner.close();
		throw e;
	} finally {
		if (warm.get(key) === entry) {
			clearTimeout(entry.timer);
			entry.timer = setTimeout(() => {
				warm.delete(key);
				entry.runner.close();
			}, WARM_MS).unref();
		}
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
	// A review being prepared shows as its game's analysis, still at work.
	const prep =
		preparing &&
		db
			.select({ id: analysis.id })
			.from(analysis)
			.where(and(eq(analysis.gameId, preparing.gameId), eq(analysis.engineId, preparing.engineId)))
			.get()?.id;
	const working = current?.id ?? prep;
	const order = [...(working !== undefined ? [working] : []), ...queue.manual, ...queue.auto];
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
	const waiting = order.filter((id) => id !== working);
	return order.flatMap((id) => {
		const r = byId.get(id);
		return r
			? [
					{
						...r,
						running: id === working,
						/** Where it is in line among those waiting, from 1; 0 while running. */
						place: waiting.indexOf(id) + 1,
						analysed: Math.max(0, r.evals - 1),
						/** While a review of it is prepared: how many of its moments are done. */
						preparing:
							id === prep && preparing
								? { done: preparing.done, total: preparing.total }
								: undefined
					}
				]
			: [];
	});
}

/** How many analyses are running or waiting, and reviews being prepared. */
export const queuedCount = () =>
	(current || preparing ? 1 : 0) + queue.manual.length + queue.auto.length;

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
