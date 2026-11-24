import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";

/**
 * Titles of the sections an article sits in, outermost first: empty for an article at the catalog's root, `null` for
 * one the navigation does not list.
 */
export const findArticleBreadcrumb = (itemLinks: ItemLink[], logicPath: string): string[] | null => {
	for (const link of itemLinks) {
		const linkLogicPath = RouterPathProvider.getLogicPath(link.pathname);
		if (linkLogicPath === logicPath) return [];
		const items = (link as CategoryLink).items;
		if (!items || !logicPath.startsWith(`${linkLogicPath}/`)) continue;
		const inner = findArticleBreadcrumb(items, logicPath);
		if (inner) return [link.title, ...inner];
	}
	return null;
};
