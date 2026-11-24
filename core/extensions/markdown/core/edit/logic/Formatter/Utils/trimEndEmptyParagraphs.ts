import type { JSONContent } from "@tiptap/react";

const isEmptyParagraph = (node: JSONContent) => node.type === "paragraph" && !node.content?.length;

/**
 * An empty paragraph keeps apart the blocks around it: at the end of a block it keeps nothing apart and is not written.
 * A block keeps one, as its content may not be empty; the document may.
 */
const trimEndEmptyParagraphs = (content: JSONContent[], keep = 0) => {
	if (!Array.isArray(content)) return;

	while (content.length > keep && isEmptyParagraph(content[content.length - 1])) content.pop();
	for (const node of content) trimEndEmptyParagraphs(node.content, 1);
};

export default trimEndEmptyParagraphs;
