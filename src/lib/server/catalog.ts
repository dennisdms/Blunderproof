import { readFileSync } from 'node:fs';

/*
 * The engines the Engines page offers, with where to download each for the server's system.
 * Every download is pinned to its SHA-256, so a changed file is refused.
 */

export type Platform = 'macos-arm64' | 'macos-x64' | 'linux-x64' | 'linux-arm64';

export interface Download {
	url: string;
	sha256: string;
	/** In bytes. */
	size: number;
	/** For an archive: the program's path inside it. */
	program?: string;
}

/** `search` engines evaluate positions; `human` ones predict the moves people play. */
export type EngineKind = 'search' | 'human';

export interface Preset {
	/** Also the folder the engine is installed in. */
	id: string;
	name: string;
	family: string;
	kind: EngineKind;
	about: string;
	/** The engine's program, for each system it's built for. */
	builds?: Partial<Record<Platform, Download>>;
	/** For Maia: the network Lc0 runs for each rating. */
	networks?: Record<string, Download>;
}

export interface Catalog {
	presets: Preset[];
	/** Lc0, which runs Maia's networks, for each system it can be downloaded for. */
	lc0: Partial<Record<Platform, Download>>;
}

const sf = (tag: string, asset: string, sha256: string, size: number): Download => ({
	url: `https://github.com/official-stockfish/Stockfish/releases/download/${tag}/${asset}`,
	sha256,
	size,
	program: `stockfish/${asset.replace(/\.tar(\.gz)?$/, '')}`
});

const sf19Mac = sf(
	'sf_19',
	'stockfish-macos-universal.tar.gz',
	'a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77',
	82323876
);
// Stockfish 16 has no Apple Silicon build; those Macs run the Intel one through Rosetta.
const sf16Mac = sf(
	'sf_16',
	'stockfish-macos-x86-64-modern.tar',
	'14a8e07f0d32b1b124b318a20b3c5060a4639c7a29f5dba77acbdbeb41b30610',
	41702400
);

const MAIA: Record<number, [string, number]> = {
	1100: ['e1cf1cd0c96b8a4fa6a275f4b9fd54ed1ffebf9fe44641b9fceded310e9619c4', 1313193],
	1200: ['ead4ba953f233ae732999ebc1e2b675378148527ebcfad2f0acbc5e4c224d98e', 1249692],
	1300: ['36195f87bf4761834baa0bf87472b18509a7261a9d7d6f1a8443261369a733f2', 1244431],
	1400: ['d5353ea6766356dad2d28920c6692f37a5f30963767f1a3105d33b4d0af011e8', 1328977],
	1500: ['35ab6f20421d59e1df3b17c5a5016947af4c6761368ef84044a9a9c7619a9a00', 1258199],
	1600: ['d2c9e5948581acf4b9fc0b1e720c5dc0fe64ce80cfc4a239d3f8a42e1176c876', 1313870],
	1700: ['d277eacd792d340a30abb464dc65127254e65cac57abca17facc469889b96478', 1313415],
	1800: ['0031ad7c4256b1fd09fbebd28418d644d68b26cd2a45df4967ccf5c7ec9c4965', 1289431],
	1900: ['e2f565f42d7cd9f122557e6dc4eb84e5bbaedceda1d404dc485d3611c7c97a12', 1262607]
};

const lc0Mac: Download = {
	url: 'https://github.com/LeelaChessZero/lc0/releases/download/v0.32.0/lc0-v0.32.0-macos_12.6.1',
	sha256: '2d276ad784fc0a9a00dc6e0a71d0340fb8805acf27a1874c769f3d8e7c60c81e',
	size: 5042416
};

export const CATALOG: Catalog = {
	presets: [
		{
			id: 'stockfish-19',
			name: 'Stockfish 19',
			family: 'Stockfish',
			kind: 'search',
			about: 'The newest and strongest, from September 2026.',
			builds: {
				'macos-arm64': sf19Mac,
				'macos-x64': sf19Mac,
				'linux-x64': sf(
					'sf_19',
					'stockfish-linux-x86-64-universal.tar.gz',
					'9defc0d4e55d49c65a6d042f3e571a39fcea499ade6dbe741b53b8c65e03611f',
					81388977
				),
				'linux-arm64': sf(
					'sf_19',
					'stockfish-linux-arm64-universal.tar.gz',
					'fe26cfd1d9db4c8af3d21e24d9ff34cacb31c1f940085a7583da11796f2bac01',
					80181250
				)
			}
		},
		{
			id: 'stockfish-17.1',
			name: 'Stockfish 17.1',
			family: 'Stockfish',
			kind: 'search',
			about: 'The release from March 2025.',
			builds: {
				'macos-arm64': sf(
					'sf_17.1',
					'stockfish-macos-m1-apple-silicon.tar',
					'4e23165eb8f353c221ff7ab6716f0a160c3993dadf90d0c0ad982a7ade4091c9',
					80753152
				),
				'macos-x64': sf(
					'sf_17.1',
					'stockfish-macos-x86-64-avx2.tar',
					'5438769678323fecbb582a6c232a0e905490bc568088e4d4f8bbb9f1fb530245',
					80191488
				),
				'linux-x64': sf(
					'sf_17.1',
					'stockfish-ubuntu-x86-64-avx2.tar',
					'09e953222dbe80aaea5c33dab265413b295cb8376418445c877708c61e31987d',
					80087040
				)
			}
		},
		{
			id: 'stockfish-16',
			name: 'Stockfish 16',
			family: 'Stockfish',
			kind: 'search',
			about:
				'From June 2023, with a network half the size: lighter, and still far stronger than people.',
			builds: {
				'macos-arm64': sf16Mac,
				'macos-x64': sf16Mac,
				'linux-x64': sf(
					'sf_16',
					'stockfish-ubuntu-x86-64-avx2.tar',
					'9a461f249ccf64689706782b12e0d00e47cb9474b67ea77f2ba1a66b1e793b17',
					41594880
				)
			}
		},
		{
			id: 'maia',
			name: 'Maia',
			family: 'Maia',
			kind: 'human',
			about:
				'Predicts the moves players rated 1100 to 1900 make. Pick the rating in the Analysis tab.',
			networks: Object.fromEntries(
				Object.entries(MAIA).map(([rating, [sha256, size]]) => [
					rating,
					{
						url: `https://github.com/CSSLab/maia-chess/releases/download/v1.0/maia-${rating}.pb.gz`,
						sha256,
						size
					}
				])
			)
		}
	],
	lc0: { 'macos-arm64': lc0Mac, 'macos-x64': lc0Mac }
};

/** The built-in catalog, or the one at `path`, used by tests to install local files. */
export const loadCatalog = (path?: string): Catalog =>
	path ? (JSON.parse(readFileSync(path, 'utf8')) as Catalog) : CATALOG;

/** The server's system, when the catalog has builds for its kind. */
export function serverPlatform(
	platform: string = process.platform,
	arch: string = process.arch
): Platform | undefined {
	const system = platform === 'darwin' ? 'macos' : platform === 'linux' ? 'linux' : undefined;
	return system && (arch === 'x64' || arch === 'arm64') ? `${system}-${arch}` : undefined;
}

const PLATFORM_NAMES: Record<Platform, string> = {
	'macos-arm64': 'macOS on Apple Silicon',
	'macos-x64': 'macOS on Intel',
	'linux-x64': 'Linux on x86-64',
	'linux-arm64': 'Linux on ARM'
};

export const describePlatform = (p: Platform | undefined) =>
	p ? PLATFORM_NAMES[p] : 'a system no engine is built for';
