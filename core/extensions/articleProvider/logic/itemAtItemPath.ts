import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import articleProviders from "@ext/articleProvider/logic/articleProviders";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";

/**
 * The item at a catalog-relative path, wherever it is kept: the catalog's own tree, or the `.gramax`
 * directory of a provider, which the tree never holds and no route reaches. Git hands back a path
 * and says nothing about which of the two it is -- nor whether it is an article at all, which is
 * why the answer keeps the type it has.
 */
const itemAtItemPath = async <T extends Item = Item>(catalog: ReadonlyCatalog, itemPath: Path): Promise<T> => {
	const item = catalog.findItemByItemPath<T>(itemPath);
	if (item) return item;

	for (const provider of articleProviders(catalog)) {
		const article = await provider.findArticleByPath(itemPath);
		if (article) return article as unknown as T;
	}

	return null;
};

export default itemAtItemPath;

export const loadItemAtItemPath = async <T extends Item = Item>(
	catalog: ReadonlyCatalog,
	itemPath: Path,
): Promise<T> => {
	if (!itemPath) return null;
	const item = await itemAtItemPath<T>(catalog, itemPath);
	if (item) return item;

	await readProviderArticles(catalog);
	return await itemAtItemPath<T>(catalog, itemPath);
};
