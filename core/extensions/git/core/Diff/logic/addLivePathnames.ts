import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";

type LiveCatalog = Pick<Catalog, "basePath" | "findItemByItemPath" | "getPathname">;

// Read from a commit, the items carry the pathname of the catalog in that commit (`repo:commit-…`), while comments are
// keyed by the live catalog's pathname: the items that exist in the live catalog get that one as well.
export const addLivePathnames = async (catalog: LiveCatalog, data: DiffFlattenTreeAnyItem[]): Promise<void> => {
	for (const entry of data) {
		if (entry.type !== "item") continue;
		const item = catalog.findItemByItemPath(catalog.basePath.join(new Path(entry.filepath.new)));
		if (item) entry.livePathname = await catalog.getPathname(item);
	}
};
