import { FIXED_COLUMN_ATTRIBUTE } from "@ext/markdown/elements/table/edit/components/Helpers/consts";
import { getHandleColumn } from "@ext/markdown/elements/table/edit/model/columnResizing/columnResizing";
import type { Node } from "prosemirror-model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "prosemirror-state";
import { columnResizingPluginKey, TableMap } from "prosemirror-tables";
import { Decoration, DecorationSet } from "prosemirror-view";

interface DraggedColumn {
	tableStart: number;
	col: number;
}

interface FixedColumnsState {
	dragged: string;
	decorations: DecorationSet;
}

const fixedColumnsPluginKey = new PluginKey<FixedColumnsState>("tableFixedColumns");

const isTable = (node: Node | null) => node?.type.spec.tableRole === "table";

const getDraggedColumn = (state: EditorState): DraggedColumn => {
	const resizing = columnResizingPluginKey.getState(state);
	if (!resizing?.dragging || resizing.activeHandle < 0) return null;

	const { start, col } = getHandleColumn(state.doc, resizing.activeHandle);
	return { tableStart: start, col };
};

const draggedKey = (dragged: DraggedColumn) => (dragged ? `${dragged.tableStart}:${dragged.col}` : "");

const getFixedColumns = (table: Node, map: TableMap, dragged: number): boolean[] => {
	const fixed: boolean[] = [];

	for (let col = 0; col < map.width; col++) {
		const cellPos = map.map[col];
		const colwidth: number[] = table.nodeAt(cellPos).attrs.colwidth;
		fixed.push(col === dragged || Boolean(colwidth?.[col - map.colCount(cellPos)]));
	}

	return fixed;
};

const decorateTable = (table: Node, tableStart: number, dragged: DraggedColumn, decorations: Decoration[]) => {
	const map = TableMap.get(table);
	const fixed = getFixedColumns(table, map, dragged?.tableStart === tableStart ? dragged.col : -1);
	if (!fixed.some(Boolean)) return;

	for (const cellPos of new Set(map.map)) {
		const { left, right } = map.findCell(cellPos);
		if (!fixed.slice(left, right).every(Boolean)) continue;

		const from = tableStart + cellPos;
		decorations.push(
			Decoration.node(from, from + table.nodeAt(cellPos).nodeSize, { [FIXED_COLUMN_ATTRIBUTE]: "" }),
		);
	}
};

// Every table inside the node, itself included, nested ones too.
const decorateTablesIn = (node: Node, pos: number, dragged: DraggedColumn, decorations: Decoration[]) => {
	if (isTable(node)) decorateTable(node, pos + 1, dragged, decorations);
	node.descendants((child, childPos) => {
		if (child.isTextblock) return false;
		if (isTable(child)) decorateTable(child, pos + 1 + childPos, dragged, decorations);
		return true;
	});
};

const buildDecorations = (doc: Node, dragged: DraggedColumn): DecorationSet => {
	const decorations: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.isTextblock) return false;
		if (!isTable(node)) return true;
		decorateTablesIn(node, pos, dragged, decorations);
		return false;
	});

	return DecorationSet.create(doc, decorations);
};

// Outermost tables the transaction changed, as positions in the new document. A step that only sets an
// attribute (`setNodeAttribute`, a mark on a node) maps nothing, so it is found by its own position.
const getTouchedTables = (tr: Transaction): number[] => {
	const touched = new Set<number>();
	const size = tr.doc.content.size;

	const addAround = (pos: number) => {
		const resolved = tr.doc.resolve(Math.min(pos, size));
		for (let depth = 1; depth <= resolved.depth; depth++) {
			if (!isTable(resolved.node(depth))) continue;
			touched.add(resolved.before(depth));
			return;
		}
		if (isTable(tr.doc.nodeAt(pos))) touched.add(pos);
	};

	const addBetween = (from: number, to: number) => {
		addAround(from);
		tr.doc.nodesBetween(from, to, (node, pos) => {
			if (isTable(node)) touched.add(pos);
			return !isTable(node) && !node.isTextblock;
		});
	};

	tr.steps.forEach((step, index) => {
		const after = tr.mapping.slice(index + 1);
		const pos = (step as { pos?: number }).pos;
		if (typeof pos === "number") addAround(tr.mapping.slice(index).map(pos, 1));

		tr.mapping.maps[index].forEach((_oldStart, _oldEnd, newStart, newEnd) => {
			addBetween(Math.min(after.map(newStart, -1), size), Math.min(after.map(newEnd, 1), size));
		});
	});

	return [...touched];
};

const updateDecorations = (decorations: DecorationSet, tr: Transaction, dragged: DraggedColumn): DecorationSet => {
	let set = decorations.map(tr.mapping, tr.doc);

	for (const pos of getTouchedTables(tr)) {
		const table = tr.doc.nodeAt(pos);
		if (!table || !isTable(table)) continue;

		const rebuilt: Decoration[] = [];
		decorateTablesIn(table, pos, dragged, rebuilt);
		set = set.remove(set.find(pos, pos + table.nodeSize)).add(tr.doc, rebuilt);
	}

	return set;
};

const fixedColumnsPlugin = new Plugin<FixedColumnsState>({
	key: fixedColumnsPluginKey,
	state: {
		init(_, state) {
			const dragged = getDraggedColumn(state);
			return { dragged: draggedKey(dragged), decorations: buildDecorations(state.doc, dragged) };
		},
		apply(tr, value, _, newState) {
			const dragged = getDraggedColumn(newState);
			const key = draggedKey(dragged);

			if (key !== value.dragged) return { dragged: key, decorations: buildDecorations(newState.doc, dragged) };
			if (!tr.docChanged) return value;
			return { dragged: key, decorations: updateDecorations(value.decorations, tr, dragged) };
		},
	},
	props: {
		decorations(state) {
			return fixedColumnsPluginKey.getState(state).decorations;
		},
	},
});

export default fixedColumnsPlugin;
