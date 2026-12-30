import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Finished reviews are listed with their database's games now. */
export const load: PageServerLoad = () => redirect(308, '/databases');
