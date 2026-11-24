import type { CatalogLink } from "@ext/navigation/NavigationLinks";

const sortCatalogLinks = (links: CatalogLink[]): CatalogLink[] =>
	[...links]
		.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "variant", ignorePunctuation: true }))
		.sort((a, b) => a.order - b.order);

export default sortCatalogLinks;
