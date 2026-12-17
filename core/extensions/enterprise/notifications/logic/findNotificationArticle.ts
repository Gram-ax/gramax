import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { logicalArticlePath } from "@core/FileStructue/backend/scanExcludes";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import Localizer from "@ext/localization/core/Localizer";

export const findNotificationArticle = (catalog: Catalog | ContextualCatalog, path: string): Article | null => {
	const itemPath = catalog.getItemRefPath(new Path(path));
	const current = catalog.findItemByItemPath<Article>(itemPath);
	if (current) return current;

	const root = catalog.getRootCategory();
	const relative = root.folderPath.subDirectory(itemPath)?.value;
	if (!relative) return null;
	const locale = Localizer.languageOf(relative, catalog.props.supportedLanguages ?? []);
	const languageRoot = locale ? resolveRootCategory(catalog, catalog.props, locale) : undefined;
	const logicPath = Path.join(root.logicPath, logicalArticlePath(relative));
	return (
		catalog.findArticle(logicPath, [], languageRoot ?? root) ??
		catalog.aliases.findArticle(logicPath, [], languageRoot)
	);
};
