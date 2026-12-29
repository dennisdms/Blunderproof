import { z } from 'zod';
import type { Db } from '../db/open';
import { searchEngine } from '../engine-refs';
import { DEPTHS, getSetting, setSetting } from '../settings';
import { fail, ok, reads, sets, type AddTools } from './tool';

/** The settings apps can use: not the MCP switch or the connected apps, so none can let itself in. */
const settings = (db: Db) => ({
	analysisDepth: getSetting(db, 'analysisDepth'),
	analysisEngine: getSetting(db, 'analysisEngine'),
	boardCoordinates: getSetting(db, 'boardCoordinates')
});

export const settingsTools: AddTools = (server, db) => {
	server.registerTool(
		'get_settings',
		{
			description:
				'Gets the app’s settings: how deep analysis searches, the engine it usually uses, and whether boards show coordinates. MCP itself is only set in the app.',
			annotations: reads
		},
		() => ok(settings(db))
	);

	server.registerTool(
		'update_settings',
		{
			description: 'Changes the app’s settings. What’s left out stays as it is.',
			inputSchema: {
				analysisDepth: z.number().int().min(DEPTHS.min).max(DEPTHS.max).optional(),
				analysisEngine: z.string().optional().describe('Id of an installed search engine'),
				boardCoordinates: z.boolean().optional()
			},
			annotations: sets
		},
		async ({ analysisDepth, analysisEngine, boardCoordinates }) => {
			if (analysisEngine !== undefined && !(await searchEngine(analysisEngine))) {
				return fail('Pick an installed engine that evaluates positions.');
			}
			if (analysisDepth !== undefined) setSetting(db, 'analysisDepth', analysisDepth);
			if (analysisEngine !== undefined) setSetting(db, 'analysisEngine', analysisEngine);
			if (boardCoordinates !== undefined) setSetting(db, 'boardCoordinates', boardCoordinates);
			return ok(settings(db));
		}
	);
};
