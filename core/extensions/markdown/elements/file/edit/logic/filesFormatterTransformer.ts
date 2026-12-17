import type { JSONContent } from "@tiptap/core";

const filesFormatterTransformer = (node: JSONContent): JSONContent | JSONContent[] => {
	if (node?.type !== "text" || !node.marks?.some((mark) => mark.type === "file")) return node;
	return {
		...node,
		marks: node.marks.map((mark) =>
			mark.type === "file" ? { ...mark, type: "link", attrs: { ...mark.attrs, hash: "", isFile: true } } : mark,
		),
	};
};

export default filesFormatterTransformer;
