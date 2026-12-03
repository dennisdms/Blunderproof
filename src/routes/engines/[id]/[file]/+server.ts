import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getEngineFile } from '#lib/server/engines.js';
import type { RequestHandler } from './$types';

const TYPES: Record<string, string> = {
	js: 'text/javascript',
	wasm: 'application/wasm'
};

// An engine's files never change: a new upload is a new engine with its own id.
export const GET: RequestHandler = ({ params }) => {
	const file = getEngineFile(db(), params.id, params.file);
	if (!file) error(404, 'No such engine file');
	const type = TYPES[params.file.split('.').pop() ?? ''] ?? 'application/octet-stream';
	return new Response(new Uint8Array(file.data), {
		headers: {
			'content-type': type,
			'content-length': String(file.size),
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
