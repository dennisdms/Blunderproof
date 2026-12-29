import { engineRefs } from '#lib/server/engine-refs.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ engines: await engineRefs() });
