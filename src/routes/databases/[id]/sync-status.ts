/** How a database's sync is going, if it is. */
export interface SyncStatus {
	running?: { month?: string; done: number; total: number; imported: number };
	queued: boolean;
}
