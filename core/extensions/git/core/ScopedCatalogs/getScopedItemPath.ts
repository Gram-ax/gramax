import type Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import { splitScopedFolderPath } from "@ext/versioning/addScopeToPath";

const getScopedItemPath = (catalog: BaseCatalog, scopedCatalog: BaseCatalog, itemPath: Path): Path | null => {
	const inCatalog = splitScopedFolderPath(catalog.basePath, itemPath);
	return inCatalog ? scopedCatalog.basePath.join(inCatalog.relative) : null;
};

export default getScopedItemPath;
