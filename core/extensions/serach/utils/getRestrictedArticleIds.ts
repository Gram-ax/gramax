import type Context from "@core/Context/Context";
import { getSearchItemFilters } from "@ext/serach/utils/getSearchItemFilters";
import type { Workspace } from "@ext/workspace/Workspace";

export const getRestrictedArticleIds = async (
	wm: Workspace,
	catalogNames: string[],
	ctx: Context,
): Promise<string[]> => {
	if (catalogNames.length === 0) return [];

	const itemFilters = getSearchItemFilters(ctx);
	return (
		await catalogNames.mapAsync(async (catalogName) => {
			const catalog = await wm.getContextlessCatalog(catalogName);
			if (!catalog) return [];
			const all = catalog.getItems().map((a) => a.ref.path.value);
			const accessible = new Set(catalog.getItems(itemFilters).map((a) => a.ref.path.value));
			return all.filter((p) => !accessible.has(p));
		})
	).flat();
};
