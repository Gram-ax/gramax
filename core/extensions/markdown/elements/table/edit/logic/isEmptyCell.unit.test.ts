import { isEmptyCell } from "@ext/markdown/elements/table/edit/logic/utils";
import { type Node, Schema } from "@tiptap/pm/model";

const schema = new Schema({
	nodes: {
		doc: { content: "tableHeader+" },
		tableHeader: { content: "block+" },
		paragraph: { content: "inline*", group: "block" },
		image: { inline: true, group: "inline", atom: true },
		text: { group: "inline" },
	},
});

const headerWith = (...inline: Node[]) =>
	schema.nodes.tableHeader.create(null, schema.nodes.paragraph.create(null, inline));

describe("isEmptyCell", () => {
	test("a header cell with one empty paragraph is empty", () => {
		expect(isEmptyCell(headerWith())).toBe(true);
	});

	test("a header cell with text is not empty", () => {
		expect(isEmptyCell(headerWith(schema.text("Status")))).toBe(false);
	});

	test("a header cell holding only an image is not empty", () => {
		expect(isEmptyCell(headerWith(schema.nodes.image.create()))).toBe(false);
	});
});
