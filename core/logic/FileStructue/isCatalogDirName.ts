import { FS_EXCLUDE_CATALOG_NAMES } from "@core/FileStructue/backend/scanExcludes";

/** Whether `name` is a top-level directory of a workspace that may hold a catalog. */
const isCatalogDirName = (name: string): boolean => {
	if (!name || name.includes("/") || name.includes("\\")) return false;
	return !name.startsWith(".") && !FS_EXCLUDE_CATALOG_NAMES.includes(name);
};

export default isCatalogDirName;
