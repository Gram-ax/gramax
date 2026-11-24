import ParserEventHandlers from "@ext/markdown/core/Parser/events/ParserEventHandlers";
import Parser from "@ext/markdown/core/Parser/Parser";
import { isMarkdownText } from "@ext/markdown/elements/pasteMarkdown/logic/markdownDetection";

export { isMarkdownText };

import { insertSlice } from "@ext/markdown/elements/copyArticles/handlers/paste/insertSlice";
import { transformPasted } from "@ext/markdown/elements/copyArticles/plugins/transformPastedTypes";
import { Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { handlePaste } from "prosemirror-tables";

const handlePasteMarkdown = async (view: EditorView, event: ClipboardEvent, slice: Slice) => {
	const text = event.clipboardData?.getData("text/plain");
	try {
		const parser = new Parser();
		new ParserEventHandlers(parser).mount();
		const editTree = await parser.editParse(text);

		const slice = Slice.fromJSON(view.state.schema, editTree);
		insertSlice(view.state.tr, view, transformPasted(slice, view.state));
	} catch {
		handlePaste(view, null, slice);
	}
};

export default handlePasteMarkdown;
