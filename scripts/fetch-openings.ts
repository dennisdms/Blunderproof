/*
 * Downloads the moves played in openings, a release of https://github.com/dennisdms/chess-openings-db,
 * with its license (CC BY-SA 4.0), unless they're there already: `node scripts/fetch-openings.ts [folder]`.
 * For a newer release, change the tag and the checksums, which are on its page.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const RELEASE = '2026-12';
const FILES = {
	'openings.sqlite': 'b60d41205b4d5f3a0e6a28d8ed61fcad2277d68be5ab755e2ecb3286a50971c1',
	'LICENSE-DATA.txt': '756576a597290a4e45e2730184426649a7ef604a1fdb578f70bf561f550c54b2'
};

const folder = process.argv[2] ?? 'data/openings';
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

await mkdir(folder, { recursive: true });
for (const [name, expected] of Object.entries(FILES)) {
	const path = join(folder, name);
	const present = await readFile(path).catch(() => undefined);
	if (present && sha256(present) === expected) continue;
	const url = `https://github.com/dennisdms/chess-openings-db/releases/download/${RELEASE}/${name}`;
	const res = await fetch(url);
	if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}.`);
	const data = new Uint8Array(await res.arrayBuffer());
	if (sha256(data) !== expected) throw new Error(`${name} isn't the file expected.`);
	// Renamed into place, so the app never opens half a file.
	await writeFile(`${path}.part`, data);
	await rename(`${path}.part`, path);
	console.log(`Downloaded ${path}`);
}
