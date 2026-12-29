import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Db } from './db/open';
import { databaseTools } from './mcp/databases';
import { deckTools } from './mcp/decks';
import { engineTools } from './mcp/engines';
import { gameTools } from './mcp/games';
import { practiceTools } from './mcp/practice';
import { reviewTools } from './mcp/reviews';
import { settingsTools } from './mcp/settings';

/*
 * The app as MCP tools, an area at a time, by the same rules as its pages. What's left to the app
 * itself is letting apps in: the MCP switch and who's connected.
 */

const instructions = `Blunderproof is the user's chess trainer: repertoire decks drilled with spaced repetition, and reviews of their own games from Chess.com.
Lists give the ids other tools take. Syncs, analyses and installs run in the background, so look again rather than wait. Moves are in SAN; evals are from White's side.
When practicing or reviewing with the user, let them think first and don't give answers away.`;

export function mcpServer(db: Db): McpServer {
	const server = new McpServer({ name: 'blunderproof', version: '0.0.1' }, { instructions });
	for (const add of [
		deckTools,
		practiceTools,
		databaseTools,
		gameTools,
		reviewTools,
		engineTools,
		settingsTools
	]) {
		add(server, db);
	}
	return server;
}
