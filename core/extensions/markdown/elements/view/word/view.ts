import type { Article } from "@core/FileStructue/Article/Article";
import { viewList } from "@ext/markdown/elements/view/word/viewList";
import { getTableWithGrouping, getTableWithoutGrouping } from "@ext/markdown/elements/view/word/viewTabe";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";
import ViewFilter from "@ext/properties/logic/ViewFilter";
import { Display, getExportDisplay } from "@ext/properties/models/display";
import type { WordBlockChild } from "@ext/wordExport/options/WordTypes";

export const viewWordLayout: WordBlockChild = async ({ tag, wordRenderContext }) => {
	const item = wordRenderContext.parserContext.getArticle();
	const attrs = "attributes" in tag ? tag.attributes : tag.attrs;

	const defs = attrs.defs || [];
	const orderby = attrs.orderby || [];
	const groupby = attrs.groupby || [];
	const select = attrs.select || [];
	const display = getExportDisplay(attrs.display);

	const catalogItems = wordRenderContext.catalog.deref.getItems(wordRenderContext.itemsFilter) as Article[];

	const data = await new ViewFilter(
		defs,
		orderby,
		groupby,
		select,
		catalogItems,
		item,
		wordRenderContext.catalog,
		display,
		wordRenderContext.itemsFilter,
		null,
		null,
		null,
	).getFilteredArticles();

	const catalogProperties = getCatalogPropertyMap(wordRenderContext.catalog);

	if (display === Display.Table) {
		return groupby
			? [await getTableWithGrouping(data, wordRenderContext.titlesMap, groupby, catalogProperties)]
			: [await getTableWithoutGrouping(data, wordRenderContext.titlesMap)];
	}

	return viewList(data, wordRenderContext.titlesMap, catalogProperties);
};
