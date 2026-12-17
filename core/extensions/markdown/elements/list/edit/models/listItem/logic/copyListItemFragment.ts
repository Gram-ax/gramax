import type { CopyFragmentHandler } from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { Fragment } from "@tiptap/pm/model";

export const copyListItemFragment: CopyFragmentHandler = ({ view, slice, plainText }) => {
	if (slice.content.firstChild?.type?.name !== "listItem") return null;

	const { $from, $to } = view.state.selection;
	const grandParent = $from.node($from.depth - 2);
	const parent = grandParent?.type?.name === "doc" ? $from.node($from.depth - 1) : grandParent;
	if (!parent) return null;

	return {
		fragment: Fragment.from(parent.copy(slice.content)),
		plainText,
		deleteRange: { from: $from.pos - 2, to: $to.pos },
	};
};
