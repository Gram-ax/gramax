import type { SelectionBookmark, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export interface PendingPaste {
	bookmark: SelectionBookmark;
	cancelled: boolean;
}

const pendingPastes = new WeakMap<EditorView, PendingPaste[]>();

const pendingOf = (view: EditorView): PendingPaste[] => {
	if (!pendingPastes.has(view)) pendingPastes.set(view, []);
	return pendingPastes.get(view);
};

export const startPendingPaste = (view: EditorView): PendingPaste => {
	const pending = { bookmark: view.state.selection.getBookmark(), cancelled: false };
	pendingOf(view).push(pending);
	return pending;
};

export const finishPendingPaste = (view: EditorView, pending: PendingPaste) => {
	const list = pendingOf(view);
	if (list.includes(pending)) list.splice(list.indexOf(pending), 1);
};

/** For the user the latest paste is the last action even before it appears, so undo takes it back first. */
export const cancelPendingPaste = (view: EditorView): boolean => {
	const list = pendingOf(view);
	// One dropped by a document swap is already gone for the user: undo goes to the one before it.
	while (list.length) {
		const pending = list.pop();
		if (pending.cancelled) continue;
		pending.cancelled = true;
		return true;
	}
	return false;
};

export const mapPendingPaste = (view: EditorView, transactions: readonly Transaction[]) => {
	for (const pending of pendingOf(view)) {
		for (const tr of transactions) {
			if (tr.getMeta("article-document-replaced")) pending.cancelled = true;
			else if (tr.docChanged) pending.bookmark = pending.bookmark.map(tr.mapping);
		}
	}
};
