import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type KeyboardRule from "@ext/markdown/elementsUtils/keyboardShortcuts/model/KeyboardRule";
import type KeyboardShortcut from "@ext/markdown/elementsUtils/keyboardShortcuts/model/KeyboardShortcut";

const keepArticleTitleOnOneLine: KeyboardRule = ({ editor }) => {
	const { doc, selection } = editor.state;
	return getEditorContext(editor).hasTitle !== false && selection.$from.parent === doc.firstChild;
};

const createParagraphInListItem: KeyboardRule = ({ editor, node, parentNode, nodePosition }) => {
	if (parentNode?.type.name !== "listItem") return false;
	if (node.isTextblock || !node.isBlock) return false;

	const newListItemPos = Math.min(nodePosition + node.nodeSize, editor.state.doc.content.size - 1);
	return editor.chain().insertContentAt(newListItemPos, "<p></p>").run();
};

const getShiftEnterShortcuts = (): KeyboardShortcut => {
	return { key: "Shift-Enter", rules: [keepArticleTitleOnOneLine, createParagraphInListItem] };
};

export default getShiftEnterShortcuts;
