import { and, asc, eq } from 'drizzle-orm';
import type { Db } from './db/open';
import { engine, engineFile } from './db/schema';

export interface UploadedFile {
	name: string;
	data: Buffer;
}

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The file to start the engine from, or what's wrong with the upload. */
export function checkEngineFiles(names: string[]): { entry: string } | { error: string } {
	if (names.length === 0) return { error: 'Choose the engine’s files.' };
	const bad = names.find((n) => !FILE_NAME.test(n));
	if (bad)
		return { error: `“${bad}” isn’t a usable file name. Use letters, digits, dots and dashes.` };
	if (new Set(names).size !== names.length) return { error: 'Two files have the same name.' };
	const scripts = names.filter((n) => n.endsWith('.js'));
	if (scripts.length !== 1) {
		return { error: 'Include exactly one .js file: the worker that starts the engine.' };
	}
	return { entry: scripts[0] };
}

/** Every engine, with its files' names and sizes. */
export function listEngines(db: Db) {
	const files = db
		.select({ engineId: engineFile.engineId, name: engineFile.name, size: engineFile.size })
		.from(engineFile)
		.orderBy(asc(engineFile.name))
		.all();
	return db
		.select()
		.from(engine)
		.orderBy(asc(engine.name))
		.all()
		.map((e) => ({
			id: e.id,
			name: e.name,
			entry: e.entry,
			files: files.filter((f) => f.engineId === e.id).map(({ name, size }) => ({ name, size }))
		}));
}

export type EngineInfo = ReturnType<typeof listEngines>[number];

export function addEngine(db: Db, name: string, files: UploadedFile[]) {
	const checked = checkEngineFiles(files.map((f) => f.name));
	if ('error' in checked) return checked;
	return db.transaction((tx) => {
		const created = tx.insert(engine).values({ name, entry: checked.entry }).returning().get();
		for (const f of files) {
			tx.insert(engineFile)
				.values({ engineId: created.id, name: f.name, size: f.data.length, data: f.data })
				.run();
		}
		return { engine: created };
	});
}

export const getEngineFile = (db: Db, engineId: string, name: string) =>
	db
		.select()
		.from(engineFile)
		.where(and(eq(engineFile.engineId, engineId), eq(engineFile.name, name)))
		.get();

export const deleteEngine = (db: Db, id: string) =>
	db.delete(engine).where(eq(engine.id, id)).run();
