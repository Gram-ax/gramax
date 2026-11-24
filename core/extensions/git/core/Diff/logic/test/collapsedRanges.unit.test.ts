import type { ChangeStop } from "@ext/git/core/Diff/logic/changeStops";
import collapsedRanges from "@ext/git/core/Diff/logic/collapsedRanges";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import topLevelBlocks from "@ext/git/core/Diff/logic/topLevelBlocks";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

const schema = getSchema();

const article = (blocks: number) =>
	Node.fromJSON(schema, {
		type: "doc",
		content: Array.from({ length: blocks }, (_, index) =>
			index === 0 ? DocCreator.h(1, "Заголовок статьи") : DocCreator.p(`Абзац ${index}`),
		) as JSONContent[],
	});

const stopsAt = (doc: Node, indexes: number[]): ChangeStop[] => {
	const blocks = topLevelBlocks(doc);
	return indexes.map((blockIndex) => ({
		pos: blocks[blockIndex].from,
		isDeleted: false,
		order: blocks[blockIndex].from,
	}));
};

const bounds = (doc: Node, indexes: number[]) => collapsedRanges({ doc, stops: stopsAt(doc, indexes) });

describe("collapsedRanges", () => {
	it("leaves a block of context around every change", () => {
		const doc = article(40);

		expect(bounds(doc, [5, 6, 30]).map((range) => [range.firstIndex, range.lastIndex])).toEqual([
			[1, 3],
			[8, 28],
			[32, 39],
		]);
	});

	it("collapses nothing between changes standing side by side", () => {
		const doc = article(10);

		expect(bounds(doc, [5, 6]).every((range) => range.firstIndex > 6 || range.lastIndex < 5)).toBe(true);
	});

	it("never hides the article title", () => {
		const doc = article(8);

		bounds(doc, [6]).forEach((range) => expect(range.firstIndex).toBeGreaterThan(0));
	});

	it("keeps the block a move marker stands on", () => {
		const doc = article(12);
		const blocks = topLevelBlocks(doc);

		const withoutMarker = collapsedRanges({ doc, stops: stopsAt(doc, [10]) });
		const withMarker = collapsedRanges({ doc, stops: stopsAt(doc, [10]), keepVisible: [blocks[5].from] });

		expect(withoutMarker).toHaveLength(1);
		expect(withMarker.map((range) => [range.firstIndex, range.lastIndex])).toEqual([
			[1, 4],
			[6, 8],
		]);
	});

	it("does not bother collapsing a single block", () => {
		const doc = article(6);

		expect(bounds(doc, [1, 3, 5])).toEqual([]);
	});
});
