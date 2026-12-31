import type { ClientInit } from '@sveltejs/kit/hooks';
import { follow } from '#lib/trail.svelte.js';

export const init: ClientInit = follow;
