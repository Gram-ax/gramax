import spansPastBlock from "@ext/git/core/Diff/logic/spansPastBlock";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";

const schema = getSchema();
const doc = schema.nodeFromJSON({
	content: [
		{ content: [{ text: "Title", type: "text" }], type: "paragraph" },
		{ content: [{ text: "Body", type: "text" }], type: "paragraph" },
	],
	type: "doc",
});

const line = (from: number, to: number) => ({ conflict: null, pos: { from, to }, type: "conflict" }) as never;

describe("spansPastBlock", () => {
	test("a stripe over the whole article is not measured by its first block", () => {
		expect(spansPastBlock(doc, line(0, doc.content.size), 0)).toBe(true);
	});

	test("a stripe on one block is measured by that block", () => {
		const first = doc.firstChild;
		expect(spansPastBlock(doc, line(0, first.nodeSize - 1), 0)).toBe(false);
	});
});
