import type { JSONContent } from "@tiptap/core";

const getArticleWithTitle = (title: string, tree: JSONContent): JSONContent => {
	return {
		type: "doc",
		content: [
			{
				type: "paragraph",
				content: title ? [{ type: "text", text: title }] : [],
			},
			...(tree?.content || []),
		],
	};
};

export default getArticleWithTitle;
