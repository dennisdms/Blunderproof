import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Catalog, Download, Platform, Preset } from '../../src/lib/server/catalog';

const PLATFORMS: Platform[] = ['macos-arm64', 'macos-x64', 'linux-x64', 'linux-arm64'];
const fixture = (name: string) => resolve(import.meta.dirname, name);

function file(path: string, program?: string): Download {
	const data = readFileSync(path);
	return {
		url: pathToFileURL(path).href,
		sha256: createHash('sha256').update(data).digest('hex'),
		size: data.length,
		program
	};
}

const everywhere = (d: Download) => Object.fromEntries(PLATFORMS.map((p) => [p, d]));

/**
 * A catalog of local files standing in for real downloads: a fake Stockfish in an archive like
 * Stockfish's, a fake Lc0 with a "network", and ones that won't start, have been tampered with, or
 * are there to delete.
 * Returns the path of its JSON, for ENGINE_CATALOG.
 */
export function makeCatalog(): string {
	const dir = mkdtempSync(join(tmpdir(), 'blunderproof-catalog-'));
	mkdirSync(join(dir, 'stockfish/src'), { recursive: true });
	copyFileSync(fixture('fake-engine'), join(dir, 'stockfish/stockfish-fake'));
	writeFileSync(join(dir, 'stockfish/README.md'), 'Read me\n');
	execFileSync('tar', ['-czf', join(dir, 'fake.tar.gz'), '-C', dir, 'stockfish']);
	writeFileSync(join(dir, 'maia-1100.pb.gz'), 'not really a 1100 network');
	writeFileSync(join(dir, 'maia-1500.pb.gz'), 'not really a 1500 network');

	const tampered = file(fixture('fake-engine'));
	tampered.sha256 = '0'.repeat(64);
	const catalog: Catalog = {
		presets: [
			{
				id: 'fake-stockfish',
				name: 'Fake Stockfish',
				family: 'Stockfish',
				kind: 'search',
				about: 'A stand-in for Stockfish.',
				builds: everywhere(file(join(dir, 'fake.tar.gz'), 'stockfish/stockfish-fake'))
			},
			{
				id: 'slow-stockfish',
				name: 'Slow Stockfish',
				family: 'Stockfish',
				kind: 'search',
				about: 'A stand-in that takes a second per position.',
				builds: everywhere(file(fixture('slow-engine')))
			},
			{
				id: 'fake-maia',
				name: 'Fake Maia',
				family: 'Maia',
				kind: 'human',
				about: 'A stand-in for Maia.',
				networks: {
					1100: file(join(dir, 'maia-1100.pb.gz')),
					1500: file(join(dir, 'maia-1500.pb.gz'))
				}
			},
			// One of each per repeated test run, since runs share the server.
			...Array.from({ length: 8 }, (_, i): Preset[] => [
				{
					id: `broken-${i}`,
					name: `Broken ${i}`,
					family: 'Other',
					kind: 'search',
					about: 'Doesn’t start.',
					builds: everywhere(file(fixture('broken-engine')))
				},
				{
					id: `tampered-${i}`,
					name: `Tampered ${i}`,
					family: 'Other',
					kind: 'search',
					about: 'Not the file it should be.',
					builds: everywhere(tampered)
				},
				{
					id: `spare-${i}`,
					name: `Spare ${i}`,
					family: 'Other',
					kind: 'search',
					about: 'One to delete.',
					builds: everywhere(file(fixture('fake-engine')))
				}
			]).flat()
		],
		lc0: everywhere(file(fixture('fake-lc0')))
	};
	const path = join(dir, 'catalog.json');
	writeFileSync(path, JSON.stringify(catalog));
	return path;
}
