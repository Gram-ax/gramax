import type { JSONContent } from "@tiptap/core";
import type { TemplateSearchItem } from "../types/constants";

const normalizeSearchValue = (value?: string | null) => (value ?? "").toLowerCase();

export const filterTemplates = <T extends TemplateSearchItem>(templates: T[], query?: string | null): T[] => {
	const normalizedQuery = normalizeSearchValue(query);

	if (!normalizedQuery) return templates;

	return templates.filter((template) => {
		const title = normalizeSearchValue(template.title);
		const description = normalizeSearchValue(template.description);

		return title.includes(normalizedQuery) || description.includes(normalizedQuery);
	});
};

const collectText = (node: JSONContent | JSONContent[], parts: string[]) => {
	if (Array.isArray(node)) {
		node.forEach((child) => collectText(child, parts));
		return;
	}
	if (!node) return;

	if (typeof node.text === "string") parts.push(node.text);
	if (Array.isArray(node.content)) collectText(node.content, parts);
};

export const getTemplateDescription = (content: JSONContent | JSONContent[] | null): string => {
	const parts: string[] = [];
	collectText(content, parts);

	return parts.join(" ").replace(/\s+/g, " ").trim();
};
