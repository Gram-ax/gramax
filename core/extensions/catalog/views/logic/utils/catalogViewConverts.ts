import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";

export const convertCatalogViewIdToScope = (view: CatalogView) => {
	return `view-${view.id}`;
};

export const convertScopeToCatalogViewId = (scope: string) => {
	return scope.split("view-").at(1);
};

export const getCatalogViewIDFromPath = (path: string) => {
	const match = path.match(/view-([^/]+)/);
	return match?.[1];
};
