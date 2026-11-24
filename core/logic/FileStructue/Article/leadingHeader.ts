import type { JSONContent } from "@tiptap/core";
import type { Content } from "./Article";

interface RenderNode {
	name?: string;
	attributes?: { level?: number };
	children?: unknown[];
}

const editHeading = ({ editTree }: Content): JSONContent[] | null => {
	const content = editTree?.content;
	const first = content?.[0];
	return first?.type === "heading" && first.attrs?.level === 1 ? content : null;
};

const renderHeading = ({ renderTree }: Content): RenderNode[] | null => {
	if (!renderTree || typeof renderTree !== "object") return null;
	const content = (("children" in renderTree && renderTree.children) ||
		("content" in renderTree && renderTree.content)) as RenderNode[] | undefined;
	const first = content?.[0];
	const isHeading = typeof first === "object" && first?.name === "Heading" && first.attributes?.level === 1;
	return isHeading ? content : null;
};

const renderedText = (node: unknown): string =>
	typeof node === "string" ? node : ((node as RenderNode | null)?.children?.map(renderedText).join("") ?? "");

/** The title the body carries itself: the level-1 heading it starts with. Reads, changes nothing. */
export const leadingHeader = (content: Content): string | null => {
	const edited = editHeading(content)?.[0];
	const text = (edited?.content ?? []).reduce((text: string, child: JSONContent) => text + (child.text ?? ""), "");
	if (text) return text;

	// The render tree flattens a node it has no schema for, so a conflict at the top of the body puts
	// one side's heading where the article's own would be. The edit tree is the one that says.
	if (content.editTree?.content?.length) return null;

	// The heading's first child is a tag, not a string, as soon as it starts with bold, a link or code.
	const rendered = (renderHeading(content)?.[0].children ?? []).map(renderedText).join("");
	return rendered || null;
};

/** Takes that heading out of the parse: the title is shown above the body, never twice. */
export const dropLeadingHeader = (content: Content): void => {
	editHeading(content)?.splice(0, 1);
	renderHeading(content)?.splice(0, 1);
};
