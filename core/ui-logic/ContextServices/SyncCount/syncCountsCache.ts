import type { CatalogSyncValues } from "./GlobalSyncCount";

const key = (workspacePath: string) => `sync-counts:${workspacePath}`;

// Paints the home page before the first count of a launch answers; errors are left to that answer.
const syncCountsCache = {
	read: (workspacePath: string): CatalogSyncValues => {
		try {
			return JSON.parse(localStorage.getItem(key(workspacePath)) ?? "{}");
		} catch {
			return {};
		}
	},

	write: (workspacePath: string, counts: CatalogSyncValues) => {
		const kept = Object.entries(counts)
			.filter(([, count]) => count.hasChanges !== undefined)
			.map(([name, { errorMessage, ...count }]) => [name, count]);
		try {
			localStorage.setItem(key(workspacePath), JSON.stringify(Object.fromEntries(kept)));
		} catch {
			// A browser that refuses storage costs the instant paint, nothing else.
		}
	},
};

export default syncCountsCache;
