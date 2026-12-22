import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Games to review are in the Inbox now. */
export const load: PageServerLoad = ({ url }) => redirect(308, `/inbox${url.search}`);
