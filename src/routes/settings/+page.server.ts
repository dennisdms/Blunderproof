import { fail } from '@sveltejs/kit';
import { addAccount, isSite, listAccounts, removeAccount, SITES } from '#lib/server/accounts.js';
import { db } from '#lib/server/db/index.js';
import { formText } from '#lib/server/form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ accounts: listAccounts(db()), sites: SITES });

export const actions: Actions = {
	add: async ({ request }) => {
		const data = await request.formData();
		const site = data.get('site');
		const name = formText(data, 'name');
		if (!isSite(site)) return fail(400, { error: 'Pick a site.' });
		if (!name) return fail(400, { error: 'Enter the name you play under.' });
		addAccount(db(), site, name);
	},
	remove: async ({ request }) => {
		removeAccount(db(), Number((await request.formData()).get('id')));
	}
};
