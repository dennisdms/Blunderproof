import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { whiteWin } from '../../review';
import { formatScore } from '../../uci';
import { evaluateFen, legalFen } from '../analyse';
import { clearQueued, removeQueued } from '../analyses';
import {
	enginePresets,
	engineRefs,
	installEngine,
	removeEngine,
	usualEngine
} from '../engine-refs';
import { serverQueue } from '../queue';
import { getSetting } from '../settings';
import { deletes, engine, fail, lineFrom, ok, reads, type AddTools } from './tool';

/** How long installing is waited for; a bigger download carries on without. */
const INSTALL_WAIT_MS = 25_000;
/** Why installs that weren't waited for failed, by engine. */
const failures = new Map<string, string>();

export const engineTools: AddTools = (server, db) => {
	server.registerTool(
		'list_engines',
		{
			description:
				'Lists the engines on offer and installed. `search` engines evaluate positions and analyse games; `human` ones play like people of a rating.',
			annotations: reads
		},
		async () => {
			const [{ presets, system }, installed] = await Promise.all([enginePresets(), engineRefs()]);
			return ok({
				system,
				installed,
				onOffer: presets.map((p) => ({ ...p, error: failures.get(p.id) }))
			});
		}
	);

	server.registerTool(
		'install_engine',
		{
			description:
				'Downloads and installs an engine on offer. A big one carries on in the background; list_engines says when it’s in.',
			inputSchema: { id: z.string().describe('Id of an engine on offer, from list_engines') }
		},
		async ({ id }) => {
			failures.delete(id);
			const install = installEngine(id);
			const waited = new AbortController();
			const result = await Promise.race([
				install,
				sleep(INSTALL_WAIT_MS, undefined, { signal: waited.signal }).catch(() => undefined)
			]);
			waited.abort();
			if (!result) {
				void install.then((r) => r.error !== undefined && failures.set(id, r.error));
				return ok({ id, installing: true });
			}
			return result.error !== undefined ? fail(result.error) : ok({ id, installed: result.name });
		}
	);

	server.registerTool(
		'remove_engine',
		{
			description: 'Deletes an installed engine. Analyses made with it stay.',
			inputSchema: { id: z.string().describe('Id of an installed engine, from list_engines') },
			annotations: deletes
		},
		async ({ id }) => {
			const { presets } = await enginePresets();
			// One that doesn't start isn't among the installed refs, but can still be removed.
			const known =
				(await engineRefs()).some((e) => e.id === id) ||
				presets.some((p) => p.id === id && p.installed);
			if (!known) return fail(`No engine with id ${id} is installed`);
			await removeEngine(id);
			return ok({ removed: id });
		}
	);

	server.registerTool(
		'evaluate_position',
		{
			description:
				'Has an engine evaluate a position at the analysis depth: the score and winning chances from White’s side, and its best line.',
			inputSchema: { fen: z.string(), engine },
			annotations: reads
		},
		async ({ fen, engine }) => {
			const legal = legalFen(fen);
			if (!legal) return fail('Not a legal position');
			const id = engine ?? (await usualEngine(getSetting(db, 'analysisEngine')))?.id;
			if (!id) return fail('Install an engine first.');
			try {
				const e = await evaluateFen(db, legal, id);
				return ok({
					engine: id,
					score: e.score && formatScore(e.score),
					whiteWins: whiteWin(e),
					line: e.pv && lineFrom(legal, e.pv, 12),
					depth: e.depth,
					over: e.end && (e.end === 'draw' ? 'draw' : `${e.end} won`)
				});
			} catch (e) {
				return fail((e as Error).message);
			}
		}
	);

	server.registerTool(
		'list_jobs',
		{
			description:
				'Lists what the server is working on and what’s waiting: game analyses in the order they’ll run, syncs, and engines being installed.',
			annotations: reads
		},
		() => ok(serverQueue(db))
	);

	server.registerTool(
		'cancel_job',
		{
			description:
				'Takes a waiting analysis out of the queue. delete_analysis stops one that’s running.',
			inputSchema: { id: z.number().int().describe('The analysis’s id, from list_jobs') },
			annotations: deletes
		},
		({ id }) => {
			const job = serverQueue(db).analyses.find((a) => a.id === id);
			if (!job) return fail(`No analysis with id ${id} is waiting`);
			if (job.running) return fail('It’s running already. Use delete_analysis to stop it.');
			removeQueued(db, id);
			return ok({ cancelled: id });
		}
	);

	server.registerTool(
		'clear_jobs',
		{
			description: 'Takes every waiting analysis out of the queue; the one running finishes.',
			annotations: deletes
		},
		() => {
			const waiting = serverQueue(db).analyses.filter((a) => !a.running).length;
			clearQueued(db);
			return ok({ cancelled: waiting });
		}
	);
};
