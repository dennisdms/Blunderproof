import { expect, test } from 'vitest';
import { push, replace, resume } from './trail.svelte';

test('a new page goes after the one you’re on, in place of what you went back from', () => {
	const trail = push(push({ urls: ['/a'], at: 0 }, '/b'), '/c');
	expect(trail).toEqual({ urls: ['/a', '/b', '/c'], at: 2 });
	expect(push({ ...trail, at: 0 }, '/d')).toEqual({ urls: ['/a', '/d'], at: 1 });
});

test('replacing a page keeps those around it', () => {
	expect(replace({ urls: ['/a', '/b', '/c'], at: 1 }, '/d')).toEqual({
		urls: ['/a', '/d', '/c'],
		at: 1
	});
});

test('a reload goes on with the trail, and a page opened anew starts one', () => {
	const kept = JSON.stringify(['/a', '/b', '/c']);
	expect(resume(kept, 1, '/b')).toEqual({ urls: ['/a', '/b', '/c'], at: 1 });
	expect(resume(kept, undefined, '/b')).toEqual({ urls: ['/b'], at: 0 });
});

test('pages before this one that aren’t known stay empty', () => {
	expect(resume(null, 2, '/c')).toEqual({ urls: ['', '', '/c'], at: 2 });
	expect(resume('not JSON', 1, '/b')).toEqual({ urls: ['', '/b'], at: 1 });
});
