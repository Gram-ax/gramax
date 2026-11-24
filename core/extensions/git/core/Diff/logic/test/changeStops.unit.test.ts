import changeStops, { conflictStops, nextStopIndex } from "@ext/git/core/Diff/logic/changeStops";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import loadDiffFixtures from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import toDiffLines from "@ext/git/core/Diff/logic/toDiffLines";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });

const stopsOf = (beforeContent: JSONContent[], afterContent: JSONContent[]) => {
	const before = doc(beforeContent);
	const after = doc(afterContent);
	return changeStops(compareDocuments(before, after, schema, OPTIONS));
};

describe("changeStops", () => {
	it("counts a conflict region once", () => {
		const conflict: GitConflictRegion = {
			base: null,
			pos: { from: 8, to: 24 },
			resolution: null,
			mine: { kind: "mine", label: "HEAD", raw: "mine", author: null, date: null, content: [] },
			incoming: {
				kind: "incoming",
				label: "topic",
				raw: "incoming",
				author: null,
				date: null,
				content: [],
			},
		};

		expect(changeStops([], [conflict])).toEqual([{ pos: 8, isDeleted: false, order: 8 }]);
	});

	it("counts a complete paragraph replacement as a deletion and an insertion", () => {
		const stops = stopsOf(
			[DocCreator.p("Test"), DocCreator.p("A")],
			[DocCreator.p("Test"), DocCreator.p("Edited before comparing")],
		);
		expect(stops).toHaveLength(2);
		expect(stops.filter((stop) => stop.isDeleted)).toHaveLength(1);
	});

	it("counts a deleted tab once, as the edited tabs block", () => {
		const fixture = loadDiffFixtures().find((item) => item.name === "tab-deleted");
		const before = Node.fromJSON(schema, fixture.before as JSONContent);
		const after = Node.fromJSON(schema, fixture.after as JSONContent);
		const stops = changeStops(compareDocuments(before, after, schema, OPTIONS));
		expect(stops).toHaveLength(1);
		expect(stops[0].isDeleted).toBe(false);
	});

	it("gives a stop to every mark the gutter draws", () => {
		const fixture = loadDiffFixtures().find((item) => item.name === "table-two-cells-edited");
		const before = Node.fromJSON(schema, fixture.before as JSONContent);
		const after = Node.fromJSON(schema, fixture.after as JSONContent);

		const changes = compareDocuments(before, after, schema, OPTIONS);
		const stops = changeStops(changes);

		expect(changes.length).toBe(2);
		expect(stops.map((stop) => stop.pos)).toEqual(toDiffLines(changes).map((line) => line.pos.from));
	});

	it("keeps a deletion and an edit in the same place as two stops", () => {
		const stops = stopsOf(
			[DocCreator.p("Первый"), DocCreator.p("Второй"), DocCreator.p("Третий")],
			[DocCreator.p("Первый"), DocCreator.p("Третий абзац переписан")],
		);

		expect(stops).toHaveLength(2);
		expect(stops.filter((stop) => stop.isDeleted)).toHaveLength(1);
	});

	it("orders stops the way the document reads", () => {
		const stops = stopsOf(
			[DocCreator.p("Первый"), DocCreator.p("Второй"), DocCreator.p("Третий")],
			[DocCreator.p("Первый изменен"), DocCreator.p("Второй"), DocCreator.p("Третий изменен")],
		);

		expect(stops.map((stop) => stop.pos)).toEqual([...stops.map((stop) => stop.pos)].sort((a, b) => a - b));
	});

	it("gives one stop to a deletion no matter how many records it makes", () => {
		const stops = changeStops([
			{ type: "deleted", from: 12, to: 12 },
			{ type: "deleted", from: 12, to: 12 },
			{ type: "deleted", from: 40, to: 40 },
		]);

		expect(stops.map((stop) => stop.pos)).toEqual([12, 40]);
		expect(stops.every((stop) => stop.isDeleted)).toBe(true);
	});

	describe("nextStopIndex", () => {
		it("returns to the first change after the last one", () => {
			let current: number | null = null;
			for (let step = 0; step < 9; step++) current = nextStopIndex(8, current, 1);

			expect(current).toBe(0);
		});

		it("steps back from nothing to the last change", () => {
			expect(nextStopIndex(8, null, -1)).toBe(7);
			expect(nextStopIndex(8, 0, -1)).toBe(7);
		});

		it("has nowhere to go without changes", () => {
			expect(nextStopIndex(0, null, 1)).toBeNull();
		});
	});

	it("stops at a conflict drawn over the title or the whole article, not only at a marker block", () => {
		const lines: ProseMirrorDiffLine[] = [
			{ conflict: null as never, pos: { from: 0, to: 12 }, property: "title", type: "conflict" },
			{ conflict: null as never, pos: { from: 40, to: 80 }, type: "conflict" },
			{ pos: { from: 100, to: 120 }, type: "added" },
		];

		expect(conflictStops(lines)).toEqual([
			{ isDeleted: false, order: 0, pos: 0 },
			{ isDeleted: false, order: 40, pos: 40 },
		]);
	});
});
