import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type TabAttrs from "@ext/markdown/elements/tabs/model/TabAttrs";
import type { JSONContent } from "@tiptap/core";
import getVisibleTabs from "./getVisibleTabs";

const filterTabsByView = (content: JSONContent, view?: CatalogView): JSONContent | JSONContent[] => {
	if (!view || !content?.content) return content;

	const children = content.content.flatMap((node) => filterTabsByView(node, view));
	if (content.type !== "tabs") return { ...content, content: children };

	const tabs = children.filter((child) => child.type === "tab");
	const visible = getVisibleTabs(
		tabs.map((tab) => (tab.attrs ?? {}) as TabAttrs),
		view,
	);

	let tabIndex = 0;
	let visibleIndex = 0;
	const filtered = children.flatMap((child) => {
		if (child.type !== "tab") return [child];
		if (!visible.indexes.includes(tabIndex++)) return [];
		return [{ ...child, attrs: { ...child.attrs, idx: visibleIndex++ } }];
	});

	if (filtered.length <= 1) return filtered;
	return { ...content, attrs: { ...content.attrs, childAttrs: visible.tabs }, content: filtered };
};

export default filterTabsByView;
