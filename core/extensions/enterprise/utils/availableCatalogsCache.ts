import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";

let entry: { key: string; catalogs: AvailableCatalog[] } | undefined;

const keyOf = (serverUrl: string, account: string) => `${serverUrl}\n${account}`;

export const getCachedAvailableCatalogs = (serverUrl: string, account: string): AvailableCatalog[] | undefined =>
	entry?.key === keyOf(serverUrl, account) ? entry.catalogs : undefined;

export const readAvailableCatalogs = (serverUrl: string, account: string): AvailableCatalog[] =>
	getCachedAvailableCatalogs(serverUrl, account) ?? [];

/** Returns whether the list differs from what `readAvailableCatalogs` served before. */
export const writeAvailableCatalogs = (serverUrl: string, account: string, catalogs: AvailableCatalog[]): boolean => {
	const changed = JSON.stringify(readAvailableCatalogs(serverUrl, account)) !== JSON.stringify(catalogs);
	entry = { key: keyOf(serverUrl, account), catalogs };
	return changed;
};
