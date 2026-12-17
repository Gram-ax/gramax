import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import type { ExportLevel } from "./sharePopoverPreferences";

export type WebPublishLevel = ExportLevel;

/** What a site covers: the catalog, a section with its articles, or one article. */
export interface WebPublishTarget {
	level: WebPublishLevel;
	/** The path in the repository the site is built from, as the server keys the catalog's sites by it. */
	scopePath: string;
	/** The catalog's title, then the titles of the sections down to what the site covers. */
	titlePath: string[];
}

interface CatalogInfo {
	name: string;
	title: string;
}

const CATEGORY_INDEX_SUFFIX = `/${CATEGORY_ROOT_FILENAME}`;
const ARTICLE_EXTENSION = ".md";

// An item's `ref.path` starts with the catalog's folder, which is the root of its repository.
const repositoryPathOf = (catalogName: string, refPath: string) => refPath.slice(catalogName.length + 1);

const sectionPathOf = (catalogName: string, category: ItemLink): string | null => {
	const path = repositoryPathOf(catalogName, category.ref.path);
	return path.endsWith(CATEGORY_INDEX_SUFFIX) ? path.slice(0, -CATEGORY_INDEX_SUFFIX.length) : null;
};

const articlePathOf = (catalogName: string, article: ItemLink): string | null => {
	const path = repositoryPathOf(catalogName, article.ref.path);
	return path.endsWith(ARTICLE_EXTENSION) ? path : null;
};

export const levelOfScope = (scopePath: string): WebPublishLevel => {
	if (!scopePath) return "catalog";
	return scopePath.endsWith(ARTICLE_EXTENSION) ? "article" : "category";
};

const findScopeItems = (items: ItemLink[], catalogName: string, scopePath: string): ItemLink[] | null => {
	for (const item of items) {
		if (articlePathOf(catalogName, item) === scopePath || sectionPathOf(catalogName, item) === scopePath)
			return [item];
		const children = item.type === ItemType.category ? ((item as CategoryLink).items ?? []) : [];
		const match = findScopeItems(children, catalogName, scopePath);
		if (match) return [item, ...match];
	}
	return null;
};

// The navigation leaves grouping sections out of the path, as the article breadcrumb does.
const titlesOf = (items: ItemLink[]) =>
	items.filter((item, index) => index === items.length - 1 || !isGroupNode(item)).map((item) => item.title);

const repositoryTitlesOf = (scopePath: string) =>
	scopePath
		.split("/")
		.filter((segment) => segment !== CATEGORY_ROOT_FILENAME)
		.map((segment) =>
			segment.endsWith(ARTICLE_EXTENSION) ? segment.slice(0, -ARTICLE_EXTENSION.length) : segment,
		);

/** The path to what a site covers; the folders in the repository once it is gone from the catalog. */
export const scopeTitlePathOf = (links: ItemLink[], catalog: CatalogInfo, scopePath: string): string[] => {
	if (!scopePath) return [catalog.title];
	const items = findScopeItems(links, catalog.name, scopePath);
	return [catalog.title, ...(items ? titlesOf(items) : repositoryTitlesOf(scopePath))];
};

/** At the article level a section is only its own page: its articles are the section level. */
export const webPublishTargetsFor = ({
	links,
	article,
	catalog,
	category,
}: {
	links: ItemLink[];
	article: ItemLink | null;
	catalog: CatalogInfo;
	category: CategoryLink | null;
}): WebPublishTarget[] => {
	const target = (level: WebPublishLevel, scopePath: string): WebPublishTarget => ({
		level,
		scopePath,
		titlePath: scopeTitlePathOf(links, catalog, scopePath),
	});
	const targets = [target("catalog", "")];
	const sectionPath = category && sectionPathOf(catalog.name, category);
	if (sectionPath) targets.push(target("category", sectionPath));
	const articlePath = article && articlePathOf(catalog.name, article);
	if (articlePath) targets.push(target("article", articlePath));
	return targets;
};
