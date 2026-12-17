import type BaseCatalog from "./BaseCatalog";

export const CATALOG_TITLE_ALREADY_EXISTS = "CATALOG_TITLE_ALREADY_EXISTS";
export const CATALOG_TITLE_CHECK_FAILED = "CATALOG_TITLE_CHECK_FAILED";

export const normalizeCatalogTitle = (title: string | undefined) => title?.trim().toLowerCase() ?? "";

export const isCatalogTitleTaken = (catalogs: Iterable<BaseCatalog>, catalogName: string, title: string) => {
	const normalized = normalizeCatalogTitle(title);
	return (
		!!normalized &&
		Array.from(catalogs).some(
			(catalog) => catalog.name !== catalogName && normalizeCatalogTitle(catalog.props.title) === normalized,
		)
	);
};
