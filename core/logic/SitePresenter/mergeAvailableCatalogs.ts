import type Style from "@components/HomePage/Cards/model/Style";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import type { CatalogLink } from "../../extensions/navigation/NavigationLinks";

const toVirtualLink = (available: AvailableCatalog): CatalogLink => ({
	name: available.name,
	pathname: "",
	status: "not-loaded",
	repo: available.repo,
	branch: available.branch,
	title: available.title || available.name,
	description: available.description ?? null,
	logo: available.logo ?? null,
	logoDark: available.logoDark ?? null,
	style: (available.style as Style) ?? null,
	group: available.group ?? null,
	order: available.order ?? 999999,
});

const pickMeta = (available: AvailableCatalog): Partial<CatalogLink> => {
	const meta: Partial<CatalogLink> = {};
	if (available.title) meta.title = available.title;
	if (available.description !== undefined) meta.description = available.description;
	if (available.logo !== undefined) meta.logo = available.logo;
	if (available.logoDark !== undefined) meta.logoDark = available.logoDark;
	if (available.style !== undefined) meta.style = available.style as Style;
	return meta;
};

/**
 * A cloning catalog has no docroot on disk yet, so it stays a placeholder and borrows GES's metadata instead of showing
 * its folder name.
 */
const mergeAvailableCatalogs = (links: CatalogLink[], available?: AvailableCatalog[]): CatalogLink[] => {
	if (!available?.length) return links;

	const byName = new Map(links.map((link) => [link.name, link]));
	const virtual: CatalogLink[] = [];

	for (const catalog of available) {
		const local = byName.get(catalog.name);
		if (!local) {
			virtual.push(toVirtualLink(catalog));
			continue;
		}
		if (local.status !== "cloning") continue;
		Object.assign(local, pickMeta(catalog));
		local.status = "space-cloning";
	}

	return [...links, ...virtual];
};

export default mergeAvailableCatalogs;
