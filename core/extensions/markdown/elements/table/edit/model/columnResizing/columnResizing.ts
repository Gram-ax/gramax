import stopOpeningPanels from "@core-ui/utils/stopOpeningPanels ";
import type { CellAttrs } from "@ext/markdown/elements/table/edit/model/columnResizing/CellAttrs";
import { updateColumnsOnResize } from "@ext/markdown/elements/table/edit/model/columnResizing/updateColumns";
import type { Attrs, Node } from "prosemirror-model";
import { type EditorState, Plugin } from "prosemirror-state";
import {
	cellAround,
	columnResizingPluginKey,
	type Dragging,
	ResizeState,
	TableMap,
	TableView,
	tableNodeTypes,
} from "prosemirror-tables";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";

const navsSymbol = Symbol();

type ColumnResizingOptions = {
	handleWidth?: number;
	cellMinWidth?: number;
	lastColumnResizable?: boolean;
	View?: typeof TableView;
};

export function columnResizing({
	handleWidth = 5,
	cellMinWidth = 25,
	View = TableView,
	lastColumnResizable = true,
}: ColumnResizingOptions = {}): Plugin {
	const plugin = new Plugin<ResizeState>({
		key: columnResizingPluginKey,
		state: {
			init(_, state) {
				plugin.spec.props.nodeViews[tableNodeTypes(state.schema).table.name] = (node) =>
					new View(node, cellMinWidth);
				return new ResizeState(-1, false);
			},
			apply(tr, prev) {
				return prev.apply(tr);
			},
		},
		props: {
			attributes: (state): Record<string, string> => {
				const pluginState = columnResizingPluginKey.getState(state);
				return pluginState && pluginState.activeHandle > -1 ? { class: "resize-cursor" } : {};
			},

			handleDOMEvents: {
				mousemove: (view, event) => {
					handleMouseMove(view, event, handleWidth, lastColumnResizable);
				},
				mouseleave: (view) => {
					handleMouseLeave(view);
				},
				mousedown: (view, event) => {
					handleMouseDown(view, event, cellMinWidth);
				},
				dblclick: (view, event) => handleDoubleClick(view, event),
			},

			decorations: (state) => {
				const pluginState = columnResizingPluginKey.getState(state);
				if (pluginState && pluginState.activeHandle > -1) {
					return handleDecorations(state, pluginState.activeHandle);
				}
			},

			nodeViews: {},
		},
	});
	return plugin;
}

function handleMouseMove(view: EditorView, event: MouseEvent, handleWidth: number, lastColumnResizable: boolean): void {
	const pluginState = columnResizingPluginKey.getState(view.state);
	if (!pluginState) return;

	if (!pluginState.dragging) {
		const target = domCellAround(event.target as HTMLElement);
		let cell = -1;
		if (target) {
			const { left, right } = target.getBoundingClientRect();
			if (event.clientX - left <= handleWidth) cell = edgeCell(view, event, "left", handleWidth);
			else if (right - event.clientX <= handleWidth) cell = edgeCell(view, event, "right", handleWidth);
		}

		if (cell !== pluginState.activeHandle) {
			if (!lastColumnResizable && cell !== -1) {
				const Cell = view.state.doc.resolve(cell);
				const table = Cell.node(-1);
				const map = TableMap.get(table);
				const tableStart = Cell.start(-1);
				const col = map.colCount(Cell.pos - tableStart) + Cell.nodeAfter.attrs.colspan - 1;

				if (col === map.width - 1) {
					return;
				}
			}

			updateHandle(view, cell);
		}
	}
}

function handleMouseLeave(view: EditorView): void {
	const pluginState = columnResizingPluginKey.getState(view.state);
	if (pluginState && pluginState.activeHandle > -1 && !pluginState.dragging) updateHandle(view, -1);
}

function handleMouseDown(view: EditorView, event: MouseEvent, cellMinWidth: number): boolean {
	const win = view.dom.ownerDocument.defaultView ?? window;
	const pluginState = columnResizingPluginKey.getState(view.state);
	if (!pluginState || pluginState.activeHandle === -1 || pluginState.dragging) return false;
	const updatePanels = () => stopOpeningPanels(navsSymbol, view, true);

	const cell = view.state.doc.nodeAt(pluginState.activeHandle);
	const width =
		measuredColWidth(view, pluginState.activeHandle) || currentColWidth(view, pluginState.activeHandle, cell.attrs);
	view.dispatch(
		view.state.tr.setMeta(columnResizingPluginKey, {
			setDragging: { startX: event.clientX, startWidth: width },
		}),
	);
	// The dragged column is marked fixed from now on; without a width of its own it would collapse.
	displayColumnWidth(view, pluginState.activeHandle, width);

	function finish(event: MouseEvent) {
		win.removeEventListener("mouseup", finish);
		win.removeEventListener("mousemove", move);
		const pluginState = columnResizingPluginKey.getState(view.state);
		if (pluginState?.dragging) {
			const moved = event.clientX !== pluginState.dragging.startX;
			// A handle of -1 means the column went away under the drag.
			if (pluginState.activeHandle >= 0 && moved)
				setColumnWidth(view, pluginState.activeHandle, draggedWidth(pluginState.dragging, event, cellMinWidth));
			else if (pluginState.activeHandle >= 0) releaseColumnDom(view, pluginState.activeHandle);
			view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setDragging: null }));
		}
	}

	function move(event: MouseEvent): void {
		updatePanels();
		if (!event.which) {
			finish(event);
			return;
		}
		const pluginState = columnResizingPluginKey.getState(view.state);
		if (!pluginState || pluginState.activeHandle < 0) return;
		if (pluginState.dragging) {
			const dragged = draggedWidth(pluginState.dragging, event, cellMinWidth);
			displayColumnWidth(view, pluginState.activeHandle, dragged);
		}
	}

	win.addEventListener("mouseup", finish);
	win.addEventListener("mousemove", move);
	event.preventDefault();
	return true;
}

function currentColWidth(view: EditorView, cellPos: number, { colspan, colwidth }: Attrs): number {
	const width = colwidth?.[colwidth.length - 1];
	if (width) return width;
	const dom = view.domAtPos(cellPos);
	const node = dom.node.childNodes[dom.offset] as HTMLElement;
	let domWidth = node.offsetWidth,
		parts = colspan;
	if (colwidth)
		for (let i = 0; i < colspan; i++)
			if (colwidth[i]) {
				domWidth -= colwidth[i];
				parts--;
			}
	return domWidth / parts;
}

function domCellAround(target: HTMLElement | null): HTMLElement | null {
	let newTarget = target;
	while (newTarget && newTarget.nodeName !== "TD" && newTarget.nodeName !== "TH") {
		newTarget = newTarget.classList?.contains("ProseMirror") ? null : (newTarget.parentNode as HTMLElement);
	}
	return newTarget;
}

function edgeCell(view: EditorView, event: MouseEvent, side: "left" | "right", handleWidth: number): number {
	// posAtCoords returns inconsistent positions when cursor is moving
	// across a collapsed table border. Use an offset to adjust the
	// target viewport coordinates away from the table border.
	const offset = side === "right" ? -handleWidth : handleWidth;
	const found = view.posAtCoords({
		left: event.clientX + offset,
		top: event.clientY,
	});
	if (!found) return -1;
	const { pos } = found;
	const Cell = cellAround(view.state.doc.resolve(pos));
	if (!Cell) return -1;
	if (side === "right") return Cell.pos;
	const map = TableMap.get(Cell.node(-1)),
		start = Cell.start(-1);
	const index = map.map.indexOf(Cell.pos - start);
	return index % map.width === 0 ? -1 : start + map.map[index - 1];
}

function draggedWidth(dragging: Dragging, event: MouseEvent, cellMinWidth: number): number {
	const offset = event.clientX - dragging.startX;
	return Math.round(Math.max(cellMinWidth, dragging.startWidth + offset));
}

function updateHandle(view: EditorView, value: number): void {
	view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: value }));
}

/** The column a resize handle belongs to: the last one the cell left of the handle spans. */
export function getHandleColumn(doc: Node, cell: number) {
	const Cell = doc.resolve(cell);
	const table = Cell.node(-1);
	const map = TableMap.get(table);
	const start = Cell.start(-1);
	const col = map.colCount(Cell.pos - start) + Cell.nodeAfter.attrs.colspan - 1;

	return { table, map, start, col };
}

const getColumn = (view: EditorView, cell: number) => getHandleColumn(view.state.doc, cell);

function getTableDom(view: EditorView, start: number): HTMLTableElement | null {
	let dom: globalThis.Node | null = view.domAtPos(start).node;
	while (dom && dom.nodeName !== "TABLE") dom = dom.parentNode;
	return dom as HTMLTableElement | null;
}

// The width the column is laid out at now, read off the measure row the table keeps in its <thead>.
function measuredColWidth(view: EditorView, cell: number): number {
	const { start, col } = getColumn(view, cell);
	// Markdown keeps a width in whole pixels.
	return Math.round(getTableDom(view, start)?.tHead?.rows[0]?.cells[col]?.getBoundingClientRect().width ?? 0);
}

// A drag that wrote nothing leaves the width it displayed on the <col>: give it back what the article holds.
function releaseColumnDom(view: EditorView, cell: number): void {
	const { table, map, start, col } = getColumn(view, cell);
	const cellPos = map.map[col];
	const width: number = table.nodeAt(cellPos).attrs.colwidth?.[col - map.colCount(cellPos)];

	const colDom = getTableDom(view, start)?.querySelector(":scope > colgroup")?.children[col] as HTMLElement;
	if (!colDom || colDom.hasAttribute("data-sticky-frozen")) return;

	if (width) {
		colDom.style.width = `${width}px`;
		colDom.style.minWidth = `${width}px`;
		return;
	}
	colDom.style.removeProperty("width");
	colDom.style.removeProperty("min-width");
}

function setColumnWidth(view: EditorView, cell: number, width: number): void {
	const { table, map, start, col } = getColumn(view, cell);
	const tr = view.state.tr;

	for (let row = 0; row < map.height; row++) {
		const pos = map.map[row * map.width + col];
		if (row > 0 && pos === map.map[(row - 1) * map.width + col]) continue;

		const attrs = table.nodeAt(pos).attrs as CellAttrs;
		const index = col - map.colCount(pos);
		const colwidth = attrs.colwidth ? attrs.colwidth.slice() : zeroes(attrs.colspan);
		if (colwidth[index] === width) continue;

		colwidth[index] = width;
		tr.setNodeMarkup(start + pos, null, { ...attrs, colwidth: colwidth.some(Boolean) ? colwidth : null });
	}

	if (tr.docChanged) view.dispatch(tr);
}

function handleDoubleClick(view: EditorView, event: MouseEvent): boolean {
	const pluginState = columnResizingPluginKey.getState(view.state);
	if (!pluginState || pluginState.activeHandle === -1) return false;

	setColumnWidth(view, pluginState.activeHandle, 0);
	releaseColumnDom(view, pluginState.activeHandle);
	event.preventDefault();
	return true;
}

function displayColumnWidth(view: EditorView, cell: number, width: number): void {
	const { table, start, col } = getColumn(view, cell);
	const dom = getTableDom(view, start);
	if (!dom) return;
	updateColumnsOnResize(table, dom.firstChild as HTMLTableColElement, dom, col, width);
}

function zeroes(n: number): 0[] {
	return Array(n).fill(0);
}

function handleDecorations(state: EditorState, cell: number): DecorationSet {
	const decorations = [];
	const Cell = state.doc.resolve(cell);
	const table = Cell.node(-1);
	if (!table) {
		return DecorationSet.empty;
	}
	const map = TableMap.get(table);
	const start = Cell.start(-1);
	const col = map.colCount(Cell.pos - start) + Cell.nodeAfter.attrs.colspan;
	for (let row = 0; row < map.height; row++) {
		const index = col + row * map.width - 1;
		// For positions that have either a different cell or the end
		// of the table to their right, and either the top of the table or
		// a different cell above them, add a decoration
		if (
			(col === map.width || map.map[index] !== map.map[index + 1]) &&
			(row === 0 || map.map[index] !== map.map[index - map.width])
		) {
			const cellPos = map.map[index];
			const pos = start + cellPos + table.nodeAt(cellPos).nodeSize - 1;
			const dom = document.createElement("div");
			dom.className = "column-resize-handle";
			decorations.push(Decoration.widget(pos, dom));
		}
	}
	return DecorationSet.create(state.doc, decorations);
}
