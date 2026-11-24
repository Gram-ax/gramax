import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";

export const keepArticlesInView = (ctx: Context, catalog: Catalog, articleIds: string[]): string[] => {
	if (!ctx.viewId?.[catalog.name]) return articleIds;
	const shown = new Set(
		catalog
			.ctx(ctx)
			.getItems()
			.map((item) => item.ref.path.value),
	);
	return articleIds.filter((id) => shown.has(id));
};
