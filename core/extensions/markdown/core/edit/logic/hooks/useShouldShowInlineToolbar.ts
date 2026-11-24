import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { cssMedia } from "@core-ui/utils/cssUtils";
import { getBlockToolbarRegistry } from "@ext/markdown/elements/article/edit/helpers/BlockToolbarRegistry";
import {
	resolveToolbarContext,
	type ToolbarContext,
} from "@ext/markdown/elements/article/edit/helpers/resolveToolbarContext";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import { CellSelection } from "prosemirror-tables";
import { useCallback } from "react";

// An open comment keeps its input under the caret's file card or a block toolbar: a click on a comment does not move
// the caret, and a click on a block selects it before an unsaved comment asks to be kept.
const isBlockToolbarBlockedByComment = (editor: Editor, context: ToolbarContext) => {
	if (context.kind === "text") return false;
	const comments = editor.storage.comment;
	const opened = comments?.openedComment;
	if (!opened || !comments.positions.has(opened.id)) return false;
	if (context.kind === "file") return true;
	const { doc } = editor.state;
	const ownsComment = (pos?: number) => pos !== undefined && doc.nodeAt(pos)?.attrs.comment?.id === opened.id;
	return !ownsComment(context.pos) && !(context.kind === "node" && ownsComment(context.parentPos));
};

export const useShouldShowInlineToolbar = () => {
	const isMobile = useMediaQuery(cssMedia.JSnarrow);

	return useCallback(
		({ editor }: { editor: Editor }) => {
			if (!editor || editor.isDestroyed || !editor.isEditable || isMobile) return false;
			const context = resolveToolbarContext(editor.state);
			if (isBlockToolbarBlockedByComment(editor, context)) return false;
			if (context.kind === "file") return true;
			if (context.kind !== "text") return !!getBlockToolbarRegistry(editor).at(context.pos);
			if (editor.state.selection.$from.parent.type.name === "code_block") return false;

			const { from, to, empty } = editor.state.selection;
			if (empty) return false;

			const text = !!editor.state.doc.textBetween(from, to);
			const isCellSelection = editor.state.selection instanceof CellSelection;

			if (
				(!text && !isCellSelection) ||
				(getEditorContext(editor).hasTitle !== false &&
					editor.state.doc.firstChild === editor.state.selection.$from.parent)
			) {
				return false;
			}

			return true;
		},
		[isMobile],
	);
};

export const subscribeToInlineToolbarChanges = (editor: Editor, refresh: (force?: boolean) => void) => {
	// Comment commands dispatch BUBBLE_MENU_REFRESH_META; the menu handles that transaction itself.
	return getBlockToolbarRegistry(editor).subscribe(refresh);
};
