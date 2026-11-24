import type { JSONContent } from "@tiptap/core";

export const mergeHighlightedText = (content: JSONContent[]): JSONContent[] => {
	const result: JSONContent[] = [];
	let run: JSONContent | undefined;

	for (const node of content) {
		const highlight = node.type === "text" ? node.marks?.find((mark) => mark.type === "highlight") : undefined;
		if (!highlight) {
			run = undefined;
			result.push(node);
			continue;
		}

		if (!run || run.attrs?.color !== highlight.attrs?.color) {
			run = { type: "highlight", attrs: highlight.attrs, content: [] };
			result.push(run);
		}
		const { marks, ...text } = node;
		const remainingMarks = marks.filter((mark) => mark.type !== "highlight");
		run.content.push(remainingMarks.length ? { ...text, marks: remainingMarks } : text);
	}

	return result;
};
