import type { Article } from "@core/FileStructue/Article/Article";
import docx from "@dynamicImports/docx";
import t from "@ext/localization/locale/translate";
import renderGanttSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/renderGanttSvg";
import isMermaidExportedAsSource from "@ext/markdown/elements/diagrams/diagrams/mermaid/isMermaidExportedAsSource";
import { WordDiagramRenderer } from "@ext/markdown/elements/diagrams/word/WordDiagramRenderer";
import buildViewGantt from "@ext/markdown/elements/view/render/logic/gantt/buildViewGantt";
import { viewList } from "@ext/markdown/elements/view/word/viewList";
import { getTableWithGrouping, getTableWithoutGrouping } from "@ext/markdown/elements/view/word/viewTabe";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import ViewFilter from "@ext/properties/logic/ViewFilter";
import { type Property, PropertyTypes, type PropertyValue, type ViewRenderGroup } from "@ext/properties/models";
import { Display, getExportDisplay } from "@ext/properties/models/display";
import type { AddOptionsWord, TitleInfo, WordBlockChild } from "@ext/wordExport/options/WordTypes";

// A Gantt goes to Word as the picture the article shows; the server has no browser to draw it and lists the articles.
const ganttPicture = async (
	data: ViewRenderGroup[],
	select: string[],
	orderby: PropertyValue[],
	catalogProperties: Map<string, Property>,
	titlesMap: Map<string, TitleInfo>,
	addOptions: AddOptionsWord,
) => {
	const [start, end] = select;
	const isDate = (id?: string) => catalogProperties.get(id)?.type === PropertyTypes.date;
	if (isMermaidExportedAsSource() || !isDate(start) || !isDate(end)) return null;

	const view = buildViewGantt(data, { start, end }, orderby, (group) => getGroupTitle(group, catalogProperties));
	if (!view.model.tasks.length) return null;

	const picture = await WordDiagramRenderer.renderSvg(renderGanttSvg(view.model), addOptions);
	if (!view.undated.length) return [picture];

	const { Paragraph } = await docx();
	const undated = await viewList([{ group: [], articles: view.undated }], titlesMap, catalogProperties);
	return [picture, new Paragraph({ text: t("properties.view.gantt.undated") }), ...undated];
};

export const viewWordLayout: WordBlockChild = async ({ tag, addOptions, wordRenderContext }) => {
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

	if (attrs.display === Display.Gantt) {
		const picture = await ganttPicture(
			data,
			select,
			orderby,
			catalogProperties,
			wordRenderContext.titlesMap,
			addOptions,
		);
		if (picture) return picture;
	}

	if (display === Display.Table) {
		return groupby
			? [await getTableWithGrouping(data, wordRenderContext.titlesMap, groupby, catalogProperties)]
			: [await getTableWithoutGrouping(data, wordRenderContext.titlesMap)];
	}

	return viewList(data, wordRenderContext.titlesMap, catalogProperties);
};
