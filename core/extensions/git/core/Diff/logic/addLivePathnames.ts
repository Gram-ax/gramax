import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";

type LiveCatalog = Pick<Catalog, "basePath" | "findItemByItemPath" | "getPathname">;

// Read from a commit, the items carry the pathname of the catalog in that commit (`repo:commit-…`), while comments are
// keyed by the live catalog's pathname: the items that exist in the live catalog get that one as well.
export const addLivePathnames = async (catalog: LiveCatalog, data: DiffFlattenTreeAnyItem[]): Promise<void> => {
	for (const entry of data) {
		// A provider's article is found by path like any other and `getPathname` will build an address
		// for it, but nothing opens that address: it has no place in the navigation to open.
		if (entry.type !== "item" || entry.provider) continue;
		const item = catalog.findItemByItemPath(catalog.basePath.join(new Path(entry.filepath.new)));
		if (item) entry.livePathname = await catalog.getPathname(item);
	}
};
