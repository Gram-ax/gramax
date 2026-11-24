import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";

export type CatalogRow = {
	repo: string;
	title: string;
	searchText: string;
	description?: string;
};

export const toCatalogRow = (repo: string, catalog?: AvailableCatalog): CatalogRow => ({
	repo,
	title: catalog?.title || repo.split("/").pop() || repo,
	searchText: catalog?.title || repo,
	description: catalog?.description,
});

export const matchesCatalogSearch = (row: CatalogRow, query: string): boolean =>
	row.searchText.toLowerCase().includes(query.toLowerCase());

export const getCatalogLabel = (repo: string, catalog?: AvailableCatalog): string =>
	catalog?.title ? `${catalog.title} · ${repo}` : repo;
