import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { MoveScores } from '../../book';
import { engineUci, parseInfo } from '../../uci';
import { MAX_SESSIONS, Session, sessions, type Engine, type EngineOptions } from '../engines';

/** Deep enough to compare opening moves by, and about a second for all of them. */
const DEPTH = 14;

/**
 * What a search engine makes of each of these moves in a legal position, by SAN, in one search.
 * Moves that aren't legal are left out. Aborting stops the engine.
 */
export function scoreMoves(
	engine: Engine,
	options: Omit<EngineOptions, 'depth' | 'lines' | 'moves'>,
	fen: string,
	sans: string[],
	signal?: AbortSignal
): Promise<MoveScores> {
	const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
	const byUci = new Map<string, string>();
	for (const san of sans) {
		const move = parseSan(pos, san);
		if (move) byUci.set(engineUci(pos, move), san);
	}
	if (!byUci.size) return Promise.resolve({});
	if (signal?.aborted) return Promise.reject(new Error('Stopped.'));
	if (sessions.size >= MAX_SESSIONS) {
		return Promise.reject(new Error('The server is already running as many engines as it allows.'));
	}
	return new Promise((resolve, reject) => {
		const scores: MoveScores = {};
		const stop = () => session.close();
		const session = new Session(
			engine,
			{ ...options, depth: DEPTH, lines: byUci.size, moves: [...byUci.keys()] },
			(e) => {
				if (e.type === 'info') {
					const line = parseInfo(e.line, pos.turn);
					const san = line && byUci.get(line.pv[0]);
					if (san) scores[san] = line.score;
				} else if (e.type === 'done') {
					resolve(scores);
					session.close();
				} else if (e.type === 'failed') reject(new Error(e.error));
			},
			() => {
				sessions.delete(session.id);
				signal?.removeEventListener('abort', stop);
				// Nothing to do if it's done.
				reject(new Error('Stopped.'));
			}
		);
		sessions.set(session.id, session);
		signal?.addEventListener('abort', stop);
		session.analyse(fen);
	});
}
