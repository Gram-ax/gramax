import type { JSONContent } from "@tiptap/core";

type InlineContent = string | { type: string; text: string };

const textNodes = (content: InlineContent[]) =>
	content
		.filter((item) => (typeof item === "string" ? item !== "" : item.text !== ""))
		.map((item) =>
			typeof item === "string"
				? { type: "text", text: item }
				: { type: "text", marks: [{ type: item.type }], text: item.text },
		);

const p = (...content: InlineContent[]) => {
	const text = textNodes(content);
	return text.length ? { type: "paragraph", content: text } : { type: "paragraph" };
};

const h = (level: number, ...content: InlineContent[]) => {
	const attrs = { id: null, level, isCustomId: false };
	const text = textNodes(content);
	return text.length ? { type: "heading", attrs, content: text } : { type: "heading", attrs };
};

const bulletList = (...listItems: JSONContent[]) => ({ type: "bulletList", content: listItems });

const listItem = (...content: JSONContent[]) => ({ type: "listItem", attrs: { isTaskItem: null }, content });

const DocCreator = { p, h, bulletList, listItem };

export default DocCreator;
