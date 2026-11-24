import type { Slice } from "@tiptap/pm/model";
import { Selection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

const insertedEnd = (tr: Transaction): number => {
	let end = tr.selection.to;
	tr.mapping.maps.at(-1)?.forEach((_from, _to, _newFrom, newTo) => {
		end = newTo;
	});
	return end;
};

export const insertSlice = (tr: Transaction, view: EditorView, slice: Slice) => {
	tr.replaceSelection(slice);
	// After a whole block ProseMirror moves the caret on to the next one, which may be a hidden scenario step.
	tr.setSelection(Selection.near(tr.doc.resolve(insertedEnd(tr)), -1));
	tr.setMeta("paste", true);
	tr.setMeta("uiEvent", "paste");
	view.dispatch(tr);
};
