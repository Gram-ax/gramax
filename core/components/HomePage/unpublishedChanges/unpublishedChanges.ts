import type { CatalogLink } from "@ext/navigation/NavigationLinks";

export const UNPUBLISHED_CHANGES_GROUP_ID = "__unpublished_changes__";

export type SyncCount = {
	changed?: number;
	push?: number;
	pull?: number;
	hasChanges?: boolean;
	unlisted?: boolean;
};

export const hasUnpublishedCatalogChanges = (syncCount?: SyncCount): boolean => {
	if (!syncCount || syncCount.unlisted) return false;
	return (syncCount.changed ?? 0) > 0 || (syncCount.push ?? 0) > 0;
};

export const selectUnpublishedCatalogLinks = (
	catalogLinks: CatalogLink[],
	syncCounts: Record<string, SyncCount>,
): CatalogLink[] => catalogLinks.filter((link) => hasUnpublishedCatalogChanges(syncCounts[link.name]));
