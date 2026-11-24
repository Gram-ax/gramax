import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import assert from "assert";
import { type ExtendedWindow, InitialDataKeys } from "./types";

export const getCatalogNameFromInitialData = (): string => {
	const extendedWindow = window as ExtendedWindow;
	const data = extendedWindow[InitialDataKeys.DATA];

	assert(data, "Initial data not found");

	const isHomePage = !data.data.catalogProps;
	if (isHomePage) return "";
	return data.data.catalogProps.name;
};

/**
 * Folder of the site's own files in the tree shipped with the page. In the cloud the catalog name
 * carries a virtual scope (`docs:release-2.0`) and the files sit under the base name.
 */
export const getSiteDirectoryName = () => {
	const catalogName = getCatalogNameFromInitialData();
	return BaseCatalog.parseName(catalogName).name;
};
