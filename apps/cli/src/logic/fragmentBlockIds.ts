import type { JSONContent } from "@tiptap/core";

/**
 * Ids of the fragments of `catalog` that a parsed article shows, nested ones too. A fragment block holds its content
 * in `attrs`; a fragment of another catalog, or one taken through a scope, is not in the catalog's own folder.
 */
const fragmentBlockIds = (node: JSONContent, catalog: string): string[] => {
	const isFragment = node.type === "fragment";
	const isOwn = isFragment && !node.attrs.type && node.attrs.owner === catalog;
	const children: JSONContent[] = [...(node.content ?? []), ...((isFragment && node.attrs.content) || [])];
	return [...(isOwn ? [node.attrs.id] : []), ...children.flatMap((child) => fragmentBlockIds(child, catalog))];
};

export default fragmentBlockIds;
