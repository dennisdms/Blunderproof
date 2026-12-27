import { error } from '@sveltejs/kit';
import { ENGINE_DEPTH, ENGINE_HASH, ENGINE_THREADS, ENGINES_DIR } from '$app/env/private';
import { LINES } from '#lib/study.js';
import { atRating, findEngines, MAX_SESSIONS, Session, sessions } from '#lib/server/engines.js';
import type { RequestHandler } from './$types';

const KEEP_ALIVE_MS = 20_000;

/**
 * Starts an engine and streams what it finds as server-sent events: `ready` with the session to
 * post positions to, `info` with each line of output, `done` when a
 * position's search ends, and `failed`. Closing the stream stops it.
 */
export const GET: RequestHandler = ({ url, request }) => {
	const found = findEngines(ENGINES_DIR).find((e) => e.id === url.searchParams.get('engine'));
	if (!found) error(404, 'No such engine');
	const rating = url.searchParams.get('rating');
	const engine = atRating(found, rating ? Number(rating) : undefined);

	let session: Session | undefined;
	let keepAlive: ReturnType<typeof setInterval> | undefined;
	const stop = () => {
		clearInterval(keepAlive);
		session?.close();
	};

	const stream = new ReadableStream<string>({
		start(controller) {
			const send = (event: string, data: unknown) => {
				try {
					controller.enqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
				} catch {
					stop(); // The browser went away.
				}
			};
			const end = () => {
				stop();
				try {
					controller.close();
				} catch {
					// Already closed.
				}
			};
			if (sessions.size >= MAX_SESSIONS) {
				send('failed', {
					error: 'The server is already running as many engines as it allows. Try again later.'
				});
				end();
				return;
			}
			const s = new Session(
				engine,
				{ threads: ENGINE_THREADS, hash: ENGINE_HASH, depth: ENGINE_DEPTH, lines: LINES },
				(e) => {
					if (e.type === 'ready') send('ready', { session: s.id });
					else if (e.type === 'info') send('info', { fen: e.fen, line: e.line });
					else if (e.type === 'done') send('done', { fen: e.fen });
					else if (e.type === 'failed') {
						send('failed', { error: e.error });
						end();
					}
				},
				() => sessions.delete(s.id)
			);
			session = s;
			sessions.set(s.id, s);
			keepAlive = setInterval(() => {
				try {
					controller.enqueue(': keep-alive\n\n');
				} catch {
					stop();
				}
			}, KEEP_ALIVE_MS);
		},
		cancel: stop
	});
	request.signal.addEventListener('abort', stop);

	return new Response(stream.pipeThrough(new TextEncoderStream()), {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
			// Tell proxies like nginx not to hold the stream back.
			'x-accel-buffering': 'no'
		}
	});
};
