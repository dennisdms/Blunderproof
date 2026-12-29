import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { z } from 'zod';
import { pvSans } from '../../uci';
import type { Db } from '../db/open';

/** Adds an area's tools to the server. */
export type AddTools = (server: McpServer, db: Db) => void;

/** A tool's answer: `value` as JSON. */
export const ok = (value: unknown): CallToolResult => ({
	content: [{ type: 'text', text: JSON.stringify(value) }]
});

/** Says why a tool couldn't do what was asked. */
export const fail = (message: string): CallToolResult => ({
	content: [{ type: 'text', text: message }],
	isError: true
});

/* What the tools of several areas ask for. */

export const reads = { readOnlyHint: true };
export const sets = { idempotentHint: true };
export const deletes = { destructiveHint: true };

export const speed = z.enum(['bullet', 'blitz', 'rapid', 'daily']);
export const result = z.enum(['won', 'lost', 'drawn']);
export const engine = z
	.string()
	.optional()
	.describe('Id of an installed search engine, from list_engines; the usual one if left out');

/** A move with its number, by its ply from 1: `3. Bc4`, `3... Nf6`. */
export const numbered = (ply: number, san: string) =>
	`${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${san}`;

/** Moves from the start as movetext: `1. e4 e5 2. Nf3`. */
export const movetext = (sans: string[]) =>
	sans.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ');

/** An engine's line from a position, as SAN, its first moves. */
export const lineFrom = (fen: string, pv: string[], most = 6) =>
	pvSans(Chess.fromSetup(parseFen(fen).unwrap()).unwrap(), pv.slice(0, most)).join(' ');
