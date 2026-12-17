export type AvailableCatalog = {
	name: string;
	repo: string;
	branch: string;
	title?: string;
	description?: string;
	logo?: string;
	logoDark?: string;
	style?: string;
	group?: string;
	order?: number;
};

export type AvailableCatalogsResponse = {
	updatedAt: string;
	catalogs: AvailableCatalog[];
};

export type RefreshAvailableCatalogsResult = { status: "ok" | "error"; changed: boolean };

export type CatalogTitleCheckRequest = {
	title: string;
	excludeRepos: string[];
};

export type CatalogTitleCheckResult = { taken: boolean } | { supported: false };
