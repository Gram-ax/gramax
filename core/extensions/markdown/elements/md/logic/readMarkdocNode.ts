import { isMarkdocNode } from "@ext/markdown/elements/md/model/markdocNodes";
import type { JSONContent } from "@tiptap/core";

const withoutMarkup = (node: JSONContent): JSONContent => {
	const { markupAttrs: _, ...attrs } = node.attrs ?? {};
	return { ...node, attrs };
};

const readMarkdocNode = (node: JSONContent): JSONContent | null => {
	if (!isMarkdocNode(node.type)) return node;
	if (node.type === "annotation" || node.type === "markup") return null;
	if (node.type === "variable")
		return node.attrs?.value ? { type: "text", text: node.attrs.value, marks: node.marks } : null;
	if (node.type === "include" && node.attrs?.error) return { type: "Error", attrs: { error: node.attrs.error } };
	if (node.type === "include") {
		const { content, ...attrs } = withoutMarkup(node).attrs;
		return { ...node, attrs, content: content ?? node.content ?? [] };
	}
	return withoutMarkup(node);
};

export default readMarkdocNode;
