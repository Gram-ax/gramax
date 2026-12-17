import type { JSONContent } from "@tiptap/react";

const isEmptyParagraph = (node: JSONContent) => node.type === "paragraph" && !node.content?.length;

/**
 * An empty paragraph keeps apart the blocks around it: at the end of a block it keeps nothing apart and is not written.
 * A block keeps one, as its content may not be empty; the document may.
 */
const trimEndEmptyParagraphs = (content: JSONContent[], keep = 0): JSONContent[] | undefined => {
	if (!Array.isArray(content)) return undefined;

	let end = content.length;
	while (end > keep && isEmptyParagraph(content[end - 1])) end--;
	return content.slice(0, end).map((node) => {
		const nodeContent = trimEndEmptyParagraphs(node.content, 1);
		return nodeContent ? { ...node, content: nodeContent } : node;
	});
};

export default trimEndEmptyParagraphs;
