import { fail, redirect } from '@sveltejs/kit';
import { createDatabase, listDatabases, MONTH, monthOf } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { isSourceId, source, SOURCES } from '#lib/server/sources/index.js';
import { SourceError } from '#lib/server/sources/source.js';
import { requestSync } from '#lib/server/syncs.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	sources: SOURCES.map((id) => ({
		id,
		name: source(id).name,
		timeClasses: source(id).timeClasses
	})),
	/** The first database is most likely your own. */
	mine: !listDatabases(db()).some((d) => d.mine),
	searchers: (await engineRefs()).filter((e) => e.kind === 'search')
});

export const actions: Actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		const sourceId = data.get('source');
		const username = formText(data, 'username');
		const since = formText(data, 'since');
		const until = formText(data, 'until') || monthOf(new Date());
		const values = { username, name: formText(data, 'name'), since, until };
		if (!isSourceId(sourceId))
			return fail(400, { ...values, error: 'Pick where the games come from.' });
		if (!/^[\w-]{1,50}$/.test(username))
			return fail(400, { ...values, error: 'Enter a username.' });
		const timeClasses = source(sourceId).timeClasses.filter((c) =>
			data.getAll('timeClasses').includes(c)
		);
		if (timeClasses.length === 0) {
			return fail(400, { ...values, error: 'Pick at least one time control.' });
		}
		if (!MONTH.test(since) || !MONTH.test(until)) {
			return fail(400, { ...values, error: 'Pick the months to import.' });
		}
		if (since > until) return fail(400, { ...values, error: 'The first month is after the last.' });
		const engine = formText(data, 'engine');
		const analyse = data.get('autoAnalyze') === 'on';
		const review = data.get('autoReview') === 'on';
		if (
			(analyse || review) &&
			!(await engineRefs()).some((e) => e.id === engine && e.kind === 'search')
		) {
			return fail(400, { ...values, error: 'Pick an installed engine for new games.' });
		}
		let id: string;
		try {
			({ id } = await createDatabase(db(), {
				name: values.name || username,
				source: sourceId,
				username,
				mine: data.get('mine') === 'on',
				timeClasses,
				since,
				autoSync: data.get('autoSync') === 'on',
				analysisEngine: analyse || review ? engine : undefined,
				autoAnalyze: analyse,
				autoReview: review
			}));
		} catch (e) {
			if (e instanceof SourceError) return fail(400, { ...values, error: e.message });
			throw e;
		}
		requestSync(db(), id, until);
		redirect(303, `/databases/${id}`);
	}
};
