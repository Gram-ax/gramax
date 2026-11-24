import type Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";

// Must run before the item is removed. The root category opens the catalog's first article, so a
// top-level item goes to its neighbour instead.
const getPathnameAfterRemoval = async (catalog: Catalog | ContextualCatalog, path: Path) => {
	try {
		const item = catalog.findItemByItemPath(path);
		const parent = item.parent;
		if (parent !== catalog.getRootCategory()) return await catalog.getPathname(parent);
		// `items` keeps the read order; the navigation shows them by `order`.
		const siblings = [...parent.items].sort((a, b) => (a.props.order ?? 0) - (b.props.order ?? 0));
		const index = siblings.indexOf(item);
		const neighbour = siblings[index - 1] ?? siblings[index + 1];
		return await catalog.getPathname(neighbour ?? parent);
	} catch {
		return null;
	}
};

export default getPathnameAfterRemoval;
