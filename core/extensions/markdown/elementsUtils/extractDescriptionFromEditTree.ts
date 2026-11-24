import type { JSONContent } from "@tiptap/core";

const MAX_LENGTH = 160;

// An inline node with no text of its own (a line break, an icon, an image) still parts the words around it.
const plainText = (node: JSONContent): string => node.text ?? node.content?.map(plainText).join("") ?? " ";

const paragraphText = (paragraph: JSONContent) => plainText(paragraph).replace(/\s+/g, " ").trim();

const isParagraph = (node: JSONContent) => node.type === "paragraph";

const firstText = (paragraphs: JSONContent[]) => paragraphs.map(paragraphText).find(Boolean) ?? "";

// Table cells hold labels rather than prose.
const nestedParagraphs = (nodes: JSONContent[]): JSONContent[] =>
	nodes.flatMap((node) => {
		if (isParagraph(node)) return [node];
		if (node.type === "table") return [];
		return nestedParagraphs(node.content ?? []);
	});

const truncateAtWord = (text: string) => {
	if (text.length <= MAX_LENGTH) return text;
	const cut = text.slice(0, MAX_LENGTH - 1);
	const lastSpace = cut.lastIndexOf(" ");
	const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
	return `${words.replace(/[\s.,:;!?…—–-]+$/u, "")}…`;
};

/** Plain text of the article's first paragraph, preferring one at the top level, cut to a search snippet. */
export default function extractDescriptionFromEditTree(editTree: JSONContent): string {
	const blocks = editTree?.content ?? [];
	return truncateAtWord(firstText(blocks.filter(isParagraph)) || firstText(nestedParagraphs(blocks)));
}
