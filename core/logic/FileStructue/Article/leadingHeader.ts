import type { JSONContent } from "@tiptap/core";
import type { Content } from "./Article";

const editHeading = ({ tree }: Content): JSONContent[] | null => {
	const content = tree?.content;
	const first = content?.[0];
	return first?.type === "heading" && first.attrs?.level === 1 ? content : null;
};

/** The title the body carries itself: the level-1 heading it starts with. Reads, changes nothing. */
export const leadingHeader = (content: Content): string | null => {
	const edited = editHeading(content)?.[0];
	const text = (edited?.content ?? []).reduce((text: string, child: JSONContent) => text + (child.text ?? ""), "");
	return text || null;
};

/** Takes that heading out of the parse: the title is shown above the body, never twice. */
export const dropLeadingHeader = (content: Content): void => {
	editHeading(content)?.splice(0, 1);
};
