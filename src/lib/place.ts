import { resolve } from '$app/paths';

/** Where a database's finished reviews are listed. */
export const reviewsHref = (databaseId: string | undefined) =>
	databaseId
		? `${resolve('/databases/[id]', { id: databaseId })}?list=reviews`
		: resolve('/databases');

const NAMES: [RegExp, string][] = [
	[/^\/$/, 'Home'],
	[/^\/inbox$/, 'Inbox'],
	[/^\/databases$/, 'Databases'],
	[/^\/databases\/new$/, 'New database'],
	[/^\/databases\/[^/]+$/, 'Database'],
	[/^\/databases\/[^/]+\/games\//, 'Game'],
	[/^\/databases\/[^/]+\/tactics$/, 'Tactics'],
	[/^\/decks$/, 'Decks'],
	[/^\/decks\/new$/, 'New deck'],
	[/^\/decks\/[^/]+$/, 'Deck'],
	[/^\/decks\/[^/]+\/practice$/, 'Practice'],
	[/^\/decks\/[^/]+\/lines$/, 'Lines'],
	[/^\/review\//, 'Review'],
	[/^\/tools$/, 'Tools'],
	[/^\/tools\/analysis$/, 'Analysis board'],
	[/^\/settings$/, 'Settings']
];

/** What a back button to a page calls it. */
export const placeName = (pathname: string): string =>
	NAMES.find(([path]) => path.test(pathname))?.[1] ?? 'the last page';
