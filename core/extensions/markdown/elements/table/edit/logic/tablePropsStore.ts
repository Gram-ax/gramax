import type { FilterAndSortProps } from "@ext/markdown/elements/table/edit/model/tableTypes";
import type { Editor } from "@tiptap/core";
import { useSyncExternalStore } from "react";

// Any stable object identifying one table instance; compared by reference.
export type TablePropsOwner = object;

type Entry = { props: FilterAndSortProps; owner: TablePropsOwner };

// Per editor: a table position means nothing outside its document, and the handlers kept here close
// over the editor, so a store outliving it keeps the whole closed article alive.
const stores = new WeakMap<Editor, Map<number, Entry>>();
const listeners = new Set<() => void>();

const storeOf = (editor: Editor) => {
	let store = stores.get(editor);
	if (!store) {
		store = new Map();
		stores.set(editor, store);
	}
	return store;
};

const subscribe = (callback: () => void) => {
	listeners.add(callback);
	return () => listeners.delete(callback);
};

const emit = () => {
	listeners.forEach((l) => l());
};

const updateTableProps = (editor: Editor, tablePos: number, props: FilterAndSortProps, owner: TablePropsOwner) => {
	storeOf(editor).set(tablePos, { props, owner });
	emit();
};

// Entries are keyed by the table's position, which moves with every edit above the table: the
// owner drops its old key so the map does not keep one stale entry per keystroke. Only the owner
// may drop it: a table inserted right above another one can write that position before the lower
// table moves off it, and the lower table's cleanup must not delete the new table's entry.
const removeTableProps = (editor: Editor, tablePos: number, owner: TablePropsOwner) => {
	const store = stores.get(editor);
	if (store?.get(tablePos)?.owner !== owner) return;
	store.delete(tablePos);
	emit();
};

const useFilterAndSortProps = (editor: Editor, tablePos: number) => {
	return useSyncExternalStore(subscribe, () => stores.get(editor)?.get(tablePos)?.props);
};

const tablePropsStore = {
	removeTableProps,
	updateTableProps,
	useFilterAndSortProps,
};

export default tablePropsStore;
