import type { CopyFragmentHandler } from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { NOTE_TITLE_NODE } from "@ext/markdown/elements/note/logic/noteTitleNode";
import { Fragment } from "@tiptap/pm/model";

export const copyNoteFragment: CopyFragmentHandler = ({ view, slice, plainText }) => {
	if (slice.content.firstChild?.type?.name !== NOTE_TITLE_NODE) return null;

	const { $from, $to } = view.state.selection;
	const sharedNode = $from.node($from.sharedDepth($to.pos));
	if (sharedNode.type.name !== "note" || !sharedNode.type.validContent(slice.content)) return null;

	return {
		fragment: Fragment.from(sharedNode.copy(slice.content)),
		plainText,
	};
};
