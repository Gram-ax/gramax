import type { JSONContent } from "@tiptap/core";

type MarkdocTag = {
	// biome-ignore lint/style/useNamingConvention: markdoc Tag protocol field
	$$mdtype: "Tag";
	name: string;
	attributes?: Record<string, unknown>;
	children: unknown[];
};

const isTag = (value: unknown): value is MarkdocTag =>
	typeof value === "object" && value !== null && (value as MarkdocTag).$$mdtype === "Tag";

const holdsTags = (value: unknown) => isTag(value) || (Array.isArray(value) && value.some(isTag));

const convertAttrs = (attrs: Record<string, unknown>) => {
	const converted: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(attrs))
		converted[key] = isTag(value) ? toJsonNode(value) : holdsTags(value) ? toContent(value) : value;
	return converted;
};

const toContent = (value: unknown): JSONContent[] =>
	(Array.isArray(value) ? value : [value]).flatMap((node) =>
		Array.isArray(node) ? toContent(node) : (toJsonNode(node) ?? []),
	);

const toJsonNode = (node: unknown): JSONContent | null => {
	if (node === null || node === undefined) return null;
	if (typeof node === "string") return { type: "text", text: node };
	if (isTag(node))
		return { type: node.name, attrs: convertAttrs(node.attributes ?? {}), content: toContent(node.children) };
	const json = node as JSONContent;
	if (json.type === "text") return json;
	return {
		...json,
		...(json.attrs ? { attrs: convertAttrs(json.attrs) } : {}),
		...(json.content ? { content: toContent(json.content) } : {}),
	};
};

const tagToJsonContent = (node: unknown): JSONContent[] => toContent(node);

export default tagToJsonContent;
