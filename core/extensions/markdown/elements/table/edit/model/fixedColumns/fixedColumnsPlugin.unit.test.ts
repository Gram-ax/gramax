import fixedColumnsPlugin from "@ext/markdown/elements/table/edit/model/fixedColumns/fixedColumnsPlugin";
import { Schema } from "prosemirror-model";
import { schema as basic } from "prosemirror-schema-basic";
import { EditorState } from "prosemirror-state";
import { tableNodes } from "prosemirror-tables";

const schema = new Schema({
	nodes: basic.spec.nodes.append(tableNodes({ tableGroup: "block", cellContent: "paragraph+", cellAttributes: {} })),
	marks: basic.spec.marks,
});
const { table, table_row: row, table_cell: cell, paragraph, doc } = schema.nodes;

const p = (text = "") => paragraph.create(null, text ? schema.text(text) : null);
const c = (text: string, colwidth: number[] = null) => cell.create({ colwidth }, p(text));
const r = (...cells: ReturnType<typeof c>[]) => row.create(null, cells);

const stateOf = (...rows: ReturnType<typeof r>[]) =>
	EditorState.create({
		doc: doc.create(null, [p("before"), table.create(null, rows)]),
		plugins: [fixedColumnsPlugin],
	});

const markedTexts = (state: EditorState) =>
	fixedColumnsPlugin
		.getState(state)
		.decorations.find()
		.map((decoration) => state.doc.nodeAt(decoration.from).textContent)
		.sort();

describe("Fixed column marks", () => {
	test("every cell of a column with a width in the first row is marked", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(c("c"), c("d")));
		expect(markedTexts(state)).toEqual(["a", "c"]);
	});

	test("a row added later is marked by its column", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(c("c"), c("d")));
		const tableNode = state.doc.child(1);
		const end = state.doc.child(0).nodeSize + tableNode.nodeSize - 1;
		const next = state.apply(state.tr.insert(end, r(c("e"), c("f"))));

		expect(markedTexts(next)).toEqual(["a", "c", "e"]);
	});

	test("an edit outside the table keeps the marks on their cells", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(c("c"), c("d")));
		const next = state.apply(state.tr.insertText("more ", 1));

		expect(markedTexts(next)).toEqual(["a", "c"]);
	});

	test("dropping the width drops the marks", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(c("c"), c("d")));
		const firstCell = state.doc.child(0).nodeSize + 2;
		const next = state.apply(
			state.tr.setNodeMarkup(firstCell, null, { ...state.doc.nodeAt(firstCell).attrs, colwidth: null }),
		);

		expect(markedTexts(next)).toEqual([]);
	});

	test("dropping the width by attribute drops the marks, and undoing it brings them back", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(c("c"), c("d")));
		const firstCell = state.doc.child(0).nodeSize + 2;
		const dropped = state.apply(state.tr.setNodeAttribute(firstCell, "colwidth", null));
		expect(markedTexts(dropped)).toEqual([]);

		const restored = dropped.apply(dropped.tr.setNodeAttribute(firstCell, "colwidth", [150]));
		expect(markedTexts(restored)).toEqual(["a", "c"]);
	});

	test("a cell spanning a column without a width stays unmarked", () => {
		const state = stateOf(r(c("a", [150]), c("b")), r(cell.create({ colspan: 2, colwidth: [150, 0] }, p("wide"))));
		expect(markedTexts(state)).toEqual(["a"]);
	});
});
