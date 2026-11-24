import { getViewArticleItem } from "@ext/markdown/elements/view/pdf/view";
import { BASE_CONFIG } from "@ext/pdfExport/config";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import type { Property, PropertyID, ViewRenderGroup } from "@ext/properties/models";
import type { Content } from "pdfmake/interfaces";

export const getViewListContent = (data: ViewRenderGroup[], context: pdfRenderContext): Content => {
	const props = getCatalogPropertyMap(context.catalog);
	const content = data.map((group) => processListGroup(group, context, props));
	return {
		stack: content,
		margin: [2, 0, 0, 0],
	};
};

const processListGroup = (
	group: ViewRenderGroup,
	context: pdfRenderContext,
	props: Map<PropertyID, Property>,
	level: number = 0,
): Content => {
	const items: Content[] = [];

	if (group.group && group.group.length > 0) {
		const groupTitle = getGroupTitle(group, props);
		if (groupTitle.length > 0) {
			items.push({
				text: groupTitle,
				margin: [0, BASE_CONFIG.FONT_SIZE * 0.5, 0, 0],
			});
		}
	}

	if (group.articles?.length > 0) {
		group.articles.forEach((article) => items.push(getViewArticleItem(article, context, true)));
	}

	if (group.subgroups?.length > 0) {
		group.subgroups.forEach((subgroup) => items.push(processListGroup(subgroup, context, props, level + 1)));
	}

	return {
		ul: items,
		margin: [BASE_CONFIG.FONT_SIZE * 0.25 * level, 0, 0, 0],
	};
};
