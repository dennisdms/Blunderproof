import { DATABASE_URL } from '$app/env/private';
import { openDb, type Db } from './open';

let instance: Db | undefined;

/** The app's database, opened and migrated on first use. */
export function db(): Db {
	return (instance ??= openDb(DATABASE_URL));
}
