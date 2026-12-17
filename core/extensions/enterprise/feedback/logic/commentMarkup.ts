import type { JSONContent } from "@tiptap/core";

export const COMMENT_MAX_LENGTH = 4000;

const LIST_NODES = new Set(["bulletList", "orderedList", "listItem"]);
const BREAKS = new Set(["hard_break", "soft_break"]);
const PLAIN_MARKS = new Set(["strong", "em", "code"]);
const INLINE = new Set(["text", "br", ...BREAKS]);
const URL_SCHEME = /^[a-z][a-z\d+.-]*:/i;

const textOf = (node: JSONContent): string => {
	if (node.text) return node.text;
	if (node.type && INLINE.has(node.type)) return " ";
	const children = node.content ?? [];
	return children.map(textOf).join(children.every((child) => child.type && INLINE.has(child.type)) ? "" : " ");
};

export const commentText = (content: JSONContent[]): string =>
	content.map(textOf).join(" ").replace(/\s+/g, " ").trim();

// Browsers drop leading/trailing C0 controls and spaces and every tab or newline before parsing a URL,
// and read a backslash as a slash, so the scheme check runs on the string the browser will actually parse.
const isIgnoredByUrlParser = (char: string) => char <= " " || char === "\u007f";
const NETWORK_PATH = /^[\\/]{2}/;

const isAllowedHref = (href: unknown): boolean => {
	if (typeof href !== "string") return false;
	const parsed = [...href].filter((char) => !isIgnoredByUrlParser(char)).join("");
	if (NETWORK_PATH.test(parsed)) return false;
	return !URL_SCHEME.test(parsed) || /^https?:/i.test(parsed);
};

const isAllowedMark = ({ type, attrs }: { type: string; attrs?: Record<string, unknown> }) =>
	PLAIN_MARKS.has(type) || (type === "link" && isAllowedHref(attrs?.href));

const plainText = (node: JSONContent): JSONContent[] => {
	const text = commentText([node]);
	return text ? [{ type: "text", text }] : [];
};

const limitInline = (node: JSONContent): JSONContent[] => {
	if (node.type === "text") return [{ ...node, marks: node.marks?.filter(isAllowedMark) }];
	if (node.type && BREAKS.has(node.type)) return [node];
	return plainText(node);
};

const limitBlock = (node: JSONContent): JSONContent[] => {
	if (node.type === "paragraph") return [{ ...node, content: node.content?.flatMap(limitInline) }];
	if (node.type && LIST_NODES.has(node.type)) return [{ ...node, content: node.content?.flatMap(limitBlock) }];
	const text = plainText(node);
	return text.length ? [{ type: "paragraph", content: text }] : [];
};

export const limitCommentContent = (content: JSONContent[]): JSONContent[] => content.flatMap(limitBlock);
