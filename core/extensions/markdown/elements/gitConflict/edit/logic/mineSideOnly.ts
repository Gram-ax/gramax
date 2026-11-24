import type { JSONContent } from "@tiptap/core";

const MINE_SIDE = "gitConflictMineSide";

/**
 * The document with every conflict replaced by the reader's own version of it.
 *
 * What renders a conflict as a decision is the editor; anything that only shows the text -- a
 * preview, a list -- would otherwise print all the sides one after another as if they were prose.
 */
const mineSideOnly = (node: JSONContent): JSONContent[] => {
	if (node.type === "gitConflict") {
		const mine = node.content?.find((side) => side.type === MINE_SIDE);
		return (mine?.content ?? []).flatMap(mineSideOnly);
	}

	if (!node.content) return [node];
	return [{ ...node, content: node.content.flatMap(mineSideOnly) }];
};

export default mineSideOnly;
