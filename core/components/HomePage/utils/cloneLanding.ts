import { type HomeFolder, type HomeSections, isHomeCatalog, isHomeFolder } from "./homeLayoutTypes";

export type CloneLanding = { href: string; selector: string };

export const catalogCardSelector = (catalogName: string) => `[data-catalog-card="${catalogName}"]`;

/**
 * Where to show a catalog whose clone has just started. A card the home page shows directly — in a section or among
 * the favorites — keeps the user on the home page; a catalog that lives only in a folder opens that folder, otherwise
 * the loading card would not be visible anywhere.
 */
const cloneLanding = (sections: HomeSections, catalogName: string, favorites: string[]): CloneLanding => {
	const selector = catalogCardSelector(catalogName);
	const items = sections.flatMap((section) => section.items);
	const isOnHome =
		favorites.includes(catalogName) || items.some((item) => isHomeCatalog(item) && item.name === catalogName);
	if (isOnHome) return { href: "/", selector };

	const folder = items.find((item): item is HomeFolder => isHomeFolder(item) && item.items.includes(catalogName));
	return { href: folder?.href ?? "/", selector };
};

export default cloneLanding;
