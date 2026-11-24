import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import {
	deletedColumnsIn,
	fitRowsToTable,
	isCellsOnlyDeletion,
	restoreDeletedColumn,
} from "@ext/git/core/Diff/logic/deletedColumns";
import { restoreDeleted } from "@ext/git/core/Diff/logic/restoreChange";
import loadDiffFixtures from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import toDiffLines from "@ext/git/core/Diff/logic/toDiffLines";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const cell = (text: string): JSONContent => ({
	type: "tableCell",
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const table = (...rows: string[][]): Node =>
	Node.fromJSON(schema, {
		type: "doc",
		content: [{ type: "table", content: rows.map((cells) => ({ type: "tableRow", content: cells.map(cell) })) }],
	});

const compare = (before: Node, after: Node) => {
	const changes = compareDocuments(before, after, schema, OPTIONS);
	return { changes, state: EditorState.create({ schema, doc: after }) };
};

describe("deleted table column", () => {
	const before = table(
		["Раздел", "Переменных", "Состояние"],
		["Боковые панели", "5", "2 мертвы"],
		["Шрифт", "1", "Жива"],
	);
	const after = table(["Раздел", "Переменных"], ["Боковые панели", "5"], ["Шрифт", "1"]);

	it("draws no bars for rows that only lost cells", () => {
		const { changes } = compare(before, after);
		expect(changes.length).toBeGreaterThan(0);
		expect(changes.every(isCellsOnlyDeletion)).toBe(true);
		expect(toDiffLines(changes)).toEqual([]);
	});

	it("brings the whole column back", () => {
		const { changes, state } = compare(before, after);
		const tr = restoreDeletedColumn(state, changes, { from: 0, to: state.doc.content.size }, 2);
		expect(tr?.doc.eq(before)).toBe(true);
	});

	it("brings back a middle column into its place", () => {
		const middleGone = table(["Раздел", "Состояние"], ["Боковые панели", "2 мертвы"], ["Шрифт", "Жива"]);
		const { changes, state } = compare(before, middleGone);
		const tr = restoreDeletedColumn(state, changes, { from: 0, to: state.doc.content.size }, 1);
		expect(tr?.doc.eq(before)).toBe(true);
	});

	it("keeps bars for a row whose text changed", () => {
		const edited = table(["Раздел", "Переменных"], ["Боковые панели", "6"], ["Шрифт", "1"]);
		const { changes } = compare(before, edited);
		expect(changes.some((change) => !isCellsOnlyDeletion(change))).toBe(true);
	});

	it("brings a column back into a row that was also edited", () => {
		const editedToo = table(["Переменных", "Состояние"], ["6", "2 мертвы"], ["1", "Жива"]);
		const { changes, state } = compare(before, editedToo);
		const tr = restoreDeletedColumn(state, changes, { from: 0, to: state.doc.content.size }, 0);
		expect(
			tr?.doc.eq(
				table(
					["Раздел", "Переменных", "Состояние"],
					["Боковые панели", "6", "2 мертвы"],
					["Шрифт", "1", "Жива"],
				),
			),
		).toBe(true);
	});

	it("brings a deleted row back without its cell of a column deleted since", () => {
		const both = table(["Раздел", "Переменных"], ["Шрифт", "1"]);
		const { changes, state } = compare(before, both);
		const row = changes.find((change) => change.type === "deleted");
		if (!row?.nodeA || row.from === undefined) throw new Error("expected a deleted row");

		const nodes = fitRowsToTable(state, changes, row.from, [row.nodeA as Node]);
		expect(nodes[0].childCount).toBe(2);
		const tr = restoreDeleted(state, row.from, nodes);
		expect(tr?.doc.eq(table(["Раздел", "Переменных"], ["Боковые панели", "5"], ["Шрифт", "1"]))).toBe(true);
	});

	it("finds the column in a real table whose rows were edited too", () => {
		const fixture = loadDiffFixtures().find(({ name }) => name === "table-column-deleted-with-edit");
		if (!fixture) throw new Error("fixture missing");
		const before = schema.nodeFromJSON(fixture.before);
		const { changes, state } = compare(before, schema.nodeFromJSON(fixture.after));
		const whole = { from: 0, to: state.doc.content.size };
		expect([...deletedColumnsIn(changes, whole)]).toEqual([0]);

		const restored = restoreDeletedColumn(state, changes, whole, 0)?.doc.firstChild;
		const original = before.firstChild;
		if (!restored || !original) throw new Error("expected a table");
		expect(restored.childCount).toBe(original.childCount);
		restored.forEach((row, _, index) => expect(row.child(0).eq(original.child(index).child(0))).toBe(true));
	});
});
