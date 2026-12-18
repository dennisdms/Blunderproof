import type { Source, SourceGame } from './source';
import { SourceError } from './source';

/*
 * Chess.com's public API: no sign-in, a player's games in monthly archives. It asks for
 * requests one at a time and a User-Agent saying who's asking.
 * https://www.chess.com/news/view/published-data-api
 */

const USER_AGENT =
	'Blunderproof (self-hosted chess trainer; https://github.com/dennisdms/Blunderproof)';

interface Archive {
	games: { pgn?: string; time_class: string; rules: string; initial_setup?: string }[];
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function chesscom(api: string): Source {
	async function get<T>(path: string, username: string): Promise<T> {
		let res: Response;
		try {
			res = await fetch(`${api}${path}`, { headers: { 'user-agent': USER_AGENT } });
		} catch {
			throw new SourceError(
				'Couldn’t reach Chess.com. Check the server’s connection and try again.'
			);
		}
		if (res.status === 404) throw new SourceError(`Chess.com has no player called “${username}”.`);
		if (res.status === 429) {
			throw new SourceError('Chess.com is limiting requests right now. Try again in a minute.');
		}
		if (!res.ok) throw new SourceError(`Chess.com answered with an error (${res.status}).`);
		return (await res.json()) as T;
	}
	const player = (username: string) => `/player/${encodeURIComponent(username.toLowerCase())}`;

	return {
		name: 'Chess.com',
		timeClasses: ['bullet', 'blitz', 'rapid', 'daily'],
		async profile(username) {
			await get(player(username), username);
		},
		async months(username) {
			const { archives } = await get<{ archives: string[] }>(
				`${player(username)}/games/archives`,
				username
			);
			return archives
				.flatMap((url) => {
					const m = url.match(/\/(\d{4})\/(\d{2})$/);
					return m ? [`${m[1]}-${m[2]}`] : [];
				})
				.sort();
		},
		async games(username, month) {
			const [y, m] = month.split('-');
			const { games } = await get<Archive>(`${player(username)}/games/${y}/${m}`, username);
			return games.flatMap((g): SourceGame[] =>
				g.pgn
					? [
							{
								pgn: g.pgn,
								timeClass: g.time_class,
								standard: g.rules === 'chess' && (!g.initial_setup || g.initial_setup === START)
							}
						]
					: []
			);
		}
	};
}
