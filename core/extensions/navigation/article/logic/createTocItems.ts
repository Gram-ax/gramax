import { isTextNode, readChildren, readNode } from "@ext/markdown/core/render/logic/readContent";
import type { JSONContent } from "@tiptap/core";
import getChildTextId from "../../../markdown/elements/heading/logic/getChildTextId";

export interface TocItem {
	url: string;
	title: string;
	items: TocItem[];
}

export interface LevelTocItem {
	url: string;
	title: string;
	level: number;
	items: TocItem[];
	isEmbedded?: boolean;
}

export const collapseTocItems = (tocItems: TocItem[]) => {
	const result = [];
	const stack = [...tocItems];

	while (stack.length) {
		const item = stack.pop();
		result.push({ ...item, items: [] });
		if (item.items.length) item.items.forEach((i) => stack.push(i));
	}

	return result;
};

const getTocItems = (tocItems: LevelTocItem[]): TocItem[] => {
	const stack: LevelTocItem[] = [];
	const result: LevelTocItem[] = [];
	for (const item of tocItems) {
		if (item.isEmbedded) {
			const stackItem = stack.length ? stack[stack.length - 1].items : result;
			stackItem.push(item);
			continue;
		}

		const newItem = {
			level: item.level,
			title: item.title,
			url: item.url,
			items: [],
		};
		while (stack.length > 0 && stack[stack.length - 1].level >= newItem.level) {
			stack.pop();
		}
		if (stack.length > 0) {
			stack[stack.length - 1].items.push(newItem);
		} else {
			result.push(newItem);
		}
		stack.push(newItem);
	}
	return result;
};

const recursiveGetText = (tag: JSONContent): string[] => {
	if (isTextNode(tag)) return [tag.text];
	if (tag.content) return readChildren(tag).flatMap((c) => recursiveGetText(c));
	return [""];
};

const getEmbeddedLevelItems = (navigation: TocItem[]): LevelTocItem[] =>
	navigation.map((item) => ({ ...item, level: 0, isEmbedded: true }));

export const getLevelTocItemsByContent = (content: JSONContent[]): LevelTocItem[] => {
	const items: LevelTocItem[] = [];

	const recursiveTraversal = (tag: JSONContent) => {
		if (!tag || isTextNode(tag)) return;

		const name = tag.type;
		const attrs = tag.attrs;
		const level = attrs?.level === 1 ? 2 : attrs?.level;

		if ((name === "heading" || name === "Heading") && (level === 4 || level === 3 || level === 2)) {
			const text = recursiveGetText(tag).join("");

			items.push({
				level: +level,
				url: `#${attrs.id?.length ? attrs.id : getChildTextId(text)}`,
				title: attrs.title ?? text,
				items: [],
			});
		}

		if (Array.isArray(attrs?.navigation)) items.push(...getEmbeddedLevelItems(attrs.navigation));

		const fragmentContent =
			(name === "Fragment" || name === "fragment") && Array.isArray(attrs?.content) ? attrs.content : undefined;
		const children = fragmentContent ? fragmentContent.flatMap((child) => readNode(child)) : readChildren(tag);
		children.forEach((child) => recursiveTraversal(child));
	};

	if (!content || !Array.isArray(content)) return items;
	content.flatMap((node) => readNode(node)).forEach((node) => recursiveTraversal(node));

	return items;
};

export default getTocItems;
