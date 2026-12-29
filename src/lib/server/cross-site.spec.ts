import { expect, it } from 'vitest';
import { isCrossSite } from './cross-site';

const FORM = 'application/x-www-form-urlencoded';

function crossSite(path: string, method: string, headers: Record<string, string>) {
	const url = new URL(path, 'https://app.example');
	return isCrossSite(new Request(url, { method, headers }), url);
}

it('refuses what another site’s page can send without asking', () => {
	const evil = { origin: 'https://evil.example' };
	expect(crossSite('/settings', 'POST', { ...evil, 'content-type': FORM })).toBe(true);
	expect(crossSite('/settings', 'POST', { ...evil, 'content-type': 'Text/Plain; a=b' })).toBe(true);
	expect(crossSite('/jobs', 'DELETE', evil)).toBe(true);
	expect(crossSite('/settings', 'POST', { 'content-type': FORM })).toBe(true);
	expect(crossSite('/authorize', 'POST', { ...evil, 'content-type': FORM })).toBe(true);
});

it('allows our own pages, reading, and apps getting their token', () => {
	const own = { origin: 'https://app.example' };
	expect(crossSite('/settings', 'POST', { ...own, 'content-type': FORM })).toBe(false);
	expect(crossSite('/settings', 'GET', { origin: 'https://evil.example' })).toBe(false);
	expect(crossSite('/register', 'POST', { 'content-type': 'application/json' })).toBe(false);
	expect(crossSite('/token', 'POST', { 'content-type': FORM })).toBe(false);
});
