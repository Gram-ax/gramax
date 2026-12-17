import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { mergeHighlightedText } from "@ext/markdown/elements/highlight/render/mergeHighlightedText";
import readMarkdocNode from "@ext/markdown/elements/md/logic/readMarkdocNode";
import { getPluginParseSignature } from "@plugins/store";
import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

const HTML_TAG_COMPONENTS = ["blockHtmlTagComponent", "inlineHtmlTagComponent"];
const LINK_MARKS = ["link", "file"];
const COMPONENT_TYPES = new Set([
	"heading",
	"paragraph",
	"strong",
	"em",
	"link",
	"s",
	"code",
	"image",
	"cut",
	"include",
	"formula",
	"video",
	"horizontal_rule",
	"tbody",
	"color",
	"alert",
	"hard_break",
	"file",
	"fragment-link",
]);
const KEEPS_ITS_ONLY_CHILD = ["inline-property"];

let cachedSchema: { schema: Schema; signature: string } | null = null;

const readerSchema = (): Schema => {
	const signature = getPluginParseSignature();
	if (cachedSchema?.signature !== signature) cachedSchema = { schema: getSchema(), signature };
	return cachedSchema.schema;
};

const sameMarks = (a: JSONContent, b: JSONContent) => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

const withSoftBreaksAsSpaces = (content: JSONContent[]) => {
	if (!content.some((child) => child.type === "soft_break")) return content;
	const read: JSONContent[] = [];
	for (const child of content) {
		const current = child.type === "soft_break" ? { type: "text", text: " ", marks: child.marks } : child;
		const last = read[read.length - 1];
		if (last?.type === "text" && current.type === "text" && sameMarks(last, current))
			read[read.length - 1] = { ...last, text: last.text + current.text };
		else read.push(current);
	}
	return read;
};

const withNoteTitle = (node: JSONContent): JSONContent => {
	const first = node.content?.[0];
	if (node.type !== "note" || first?.type !== "noteTitle") return node;
	const title = (first.content ?? []).map((child) => child.text ?? "").join("");
	return { ...node, attrs: { ...(node.attrs ?? {}), title }, content: node.content.slice(1) };
};

const collapsesIntoItsChild = (node: JSONContent, schema: Schema) => {
	if (schema.marks[node.type]) return false;
	const content = withSoftBreaksAsSpaces(node.content ?? []);
	const only = content.length === 1 ? content[0] : null;
	return (
		!!only &&
		only.type !== "text" &&
		!!schema.nodes[only.type]?.isInline &&
		!KEEPS_ITS_ONLY_CHILD.includes(only.type) &&
		readMarkdocNode(only)?.type !== "text"
	);
};

const wrapInMarks = (node: JSONContent, schema: Schema): JSONContent => {
	if (!node.marks?.length) return node;
	const { marks, ...bare } = node;
	const rank = (type: string) => (schema.marks[type] as unknown as { rank?: number })?.rank ?? 0;
	const byRank = [...marks].sort((a, b) => rank(b.type) - rank(a.type));
	return byRank.reduce<JSONContent>(
		(inner, mark) => ({ type: mark.type, attrs: mark.attrs ?? {}, content: [inner] }),
		bare,
	);
};

const joinsPrevious = (node: JSONContent, previous: JSONContent) =>
	LINK_MARKS.includes(node.type) && COMPONENT_TYPES.has(previous?.type) && previous.attrs?.href === node.attrs?.href;

const withLinksJoined = (nodes: JSONContent[]) => {
	if (!nodes.some((node, index) => index > 0 && joinsPrevious(node, nodes[index - 1]))) return nodes;
	const read: JSONContent[] = [];
	for (const node of nodes) {
		const previous = read[read.length - 1];
		if (joinsPrevious(node, previous))
			read[read.length - 1] = { ...previous, content: [...(previous.content ?? []), ...(node.content ?? [])] };
		else read.push(node);
	}
	return read;
};

export const readNode = (input: JSONContent, schema: Schema = readerSchema()): JSONContent[] => {
	const node = input && readMarkdocNode(input);
	if (!node) return [];
	if (HTML_TAG_COMPONENTS.includes(node.type)) {
		const content = node.attrs?.content;
		return (Array.isArray(content) ? content : [content]).flatMap((child) => readNode(child, schema));
	}
	const shown = withNoteTitle(node.attrs || node.type === "text" ? node : { ...node, attrs: {} });
	if (collapsesIntoItsChild(shown, schema)) return readNode(withSoftBreaksAsSpaces(shown.content)[0], schema);
	return [wrapInMarks(shown, schema)];
};

export const readChildren = (node: JSONContent, schema: Schema = readerSchema()): JSONContent[] => {
	const content = mergeHighlightedText(withSoftBreaksAsSpaces(withNoteTitle(node).content ?? []));
	return withLinksJoined(content.flatMap((child) => readNode(child, schema)));
};

export const isTextNode = (node: JSONContent): node is JSONContent & { type: "text"; text: string } =>
	node?.type === "text";
