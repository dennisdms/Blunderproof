import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Engines are a section of Settings now. */
export const load: PageServerLoad = () => redirect(308, '/settings#engines');
