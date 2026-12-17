import type { JSONContent } from "@tiptap/core";
import type { FragmentListItem } from "../types/constants";

const normalizeSearchValue = (value?: string | null) => (value ?? "").toLowerCase();

export const filterFragments = (fragments: FragmentListItem[], query?: string | null) => {
	const normalizedQuery = normalizeSearchValue(query);

	return fragments.filter((fragment) => {
		const title = normalizeSearchValue(fragment.title);
		const description = normalizeSearchValue(fragment.description);

		return title.includes(normalizedQuery) || description.includes(normalizedQuery);
	});
};

const collectRenderText = (node: JSONContent | JSONContent[], parts: string[]) => {
	if (Array.isArray(node)) {
		node.forEach((child) => collectRenderText(child, parts));
		return;
	}
	if (!node) return;

	if (node.text) parts.push(node.text);
	node.content?.forEach((child) => collectRenderText(child, parts));
};

export const getFragmentDescription = (content: JSONContent | JSONContent[]) => {
	const parts: string[] = [];
	collectRenderText(content, parts);
	return parts.join(" ").replace(/\s+/g, " ").trim();
};
