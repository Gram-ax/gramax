import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type { RenderableTreeNodes } from "@ext/markdown/core/render/logic/Markdoc";
import type TabAttrs from "@ext/markdown/elements/tabs/model/TabAttrs";
import getVisibleTabs from "./getVisibleTabs";

interface TagLike {
	name: string;
	attributes?: Record<string, unknown>;
	children?: ContentTree[];
}

type ContentTree = RenderableTreeNodes | TagLike;

const isTagLike = (content: ContentTree): content is TagLike =>
	!!content && typeof content === "object" && "name" in content;

const filterTabsByView = (content: ContentTree, view?: CatalogView): ContentTree => {
	if (!view || !content) return content;
	if (Array.isArray(content)) return content.flatMap((node) => filterTabsByView(node, view)) as ContentTree;

	if (isTagLike(content)) {
		const children = (content.children ?? []).flatMap((node) => filterTabsByView(node, view));
		if (content.name !== "tabs") return { ...content, children };

		const tabs = children.filter((child) => isTagLike(child) && child.name === "tab") as TagLike[];
		const visible = getVisibleTabs(
			tabs.map((tab) => (tab.attributes ?? {}) as TabAttrs),
			view,
		);

		let tabIndex = 0;
		let visibleIndex = 0;
		const filtered = children.flatMap((child) => {
			if (!isTagLike(child) || child.name !== "tab") return [child];
			if (!visible.indexes.includes(tabIndex++)) return [];
			return [{ ...child, attributes: { ...child.attributes, idx: visibleIndex++ } }];
		});

		if (filtered.length <= 1) return filtered as ContentTree;
		return { ...content, attributes: { ...content.attributes, childAttrs: visible.tabs }, children: filtered };
	}

	return content;
};

export default filterTabsByView;
