import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { getSearchItemFilters } from "@ext/serach/utils/getSearchItemFilters";

export const getAccessibleArticleIds = async (ctx: Context, catalog: Catalog, requireExactLanguageMatch = false) => {
	const filters = getSearchItemFilters(ctx, { requireExactLanguageMatch });
	const articles = catalog?.getItems(filters) ?? [];
	return articles.map((a) => a.ref.path.value);
};
