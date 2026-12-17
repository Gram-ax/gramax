import { Extension } from "@tiptap/core";

// The browser's own Tab would move the focus out of the article to the next control on the page and scroll to it.
// Runs after every other keymap: a Tab no element used does nothing. Fields inside node views keep their own Tab,
// their events never reach the editor's keymaps.
const TabStaysInEditor = Extension.create({
	name: "TabStaysInEditor",
	priority: 1,

	addKeyboardShortcuts() {
		const swallow = () => this.editor.isEditable;
		return { Tab: swallow, "Shift-Tab": swallow };
	},
});

export default TabStaysInEditor;
