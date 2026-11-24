import type { Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";

// ProseMirror's deleteSelection deletes a node whose whole content is selected,
// and with a list at an edge of the selection that node is the note itself.
const findNoteRemovedBySelection = (state: EditorState, noteName: string) => {
	const { $from, $to } = state.selection;
	const { mapping } = state.tr.deleteSelection();
	const sharedDepth = $from.sharedDepth($to.pos);

	for (let depth = sharedDepth; depth >= 1; depth--) {
		if ($from.node(depth).type.name !== noteName) continue;
		if (mapping.mapResult($from.before(depth)).deletedAfter) return depth;
	}
	return null;
};

const clearSelectedNoteContent = (editor: Editor, noteName: string) => {
	const { state } = editor;
	if (state.selection.empty || !(state.selection instanceof TextSelection)) return false;

	const depth = findNoteRemovedBySelection(state, noteName);
	if (depth === null) return false;

	const { $from } = state.selection;
	const { nodes } = state.schema;
	const contentStart = $from.start(depth);
	const contentEnd = $from.end(depth);
	const title = $from.node(depth).firstChild.type === nodes.noteTitle ? [nodes.noteTitle.create()] : [];
	const content = [...title, nodes.paragraph.create()];

	return editor.commands.command(({ tr }) => {
		tr.replaceWith(contentStart, contentEnd, content);
		tr.setSelection(TextSelection.create(tr.doc, contentStart + 2 * title.length + 1));
		return true;
	});
};

export default clearSelectedNoteContent;
