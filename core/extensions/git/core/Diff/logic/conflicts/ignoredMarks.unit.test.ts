import threeWayMerge from "@ext/git/core/Diff/logic/conflicts/threeWayMerge";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const code = (text: string, id?: string): JSONContent => ({
	type: "code_block",
	attrs: { language: "js", ...(id && { comment: { id } }) },
	content: [{ type: "text", text }],
});

const paragraph = (text: string, id?: string): JSONContent => ({
	type: "paragraph",
	content: [{ type: "text", text, ...(id && { marks: [{ type: "comment", attrs: { id } }] }) }],
});

const list = (...items: JSONContent[]): JSONContent => ({
	type: "orderedList",
	content: items.map((item) => ({ type: "listItem", content: [item] })),
});

describe("merge comment anchors", () => {
	test("carries a code block comment when the other side edits the code", () => {
		const base = doc(code("const version = 1"));
		const mine = doc(code("const version = 1", "c1"));
		const incoming = doc(code("const version = 2"));

		const merged = threeWayMerge(base, mine, incoming, schema);

		expect(merged.conflicts).toEqual([]);
		expect(merged.doc.content).toEqual(schema.nodeFromJSON(doc(code("const version = 2", "c1"))).toJSON().content);
	});

	test("removes a code block comment when the other side edits the code", () => {
		const base = doc(code("const version = 1", "c1"));
		const mine = doc(code("const version = 1"));
		const incoming = doc(code("const version = 2", "c1"));

		const merged = threeWayMerge(base, mine, incoming, schema);

		expect(merged.conflicts).toEqual([]);
		expect(merged.doc.content).toEqual(schema.nodeFromJSON(doc(code("const version = 2"))).toJSON().content);
	});

	test("does not reattach a comment to the same word in another list item", () => {
		const base = doc(list(paragraph("cat"), paragraph("another cat")));
		const mine = doc(list(paragraph("cat", "c1"), paragraph("another cat")));
		const incoming = doc(list(paragraph("dog"), paragraph("another cat")));

		const merged = threeWayMerge(base, mine, incoming, schema);

		expect(merged.conflicts).toEqual([]);
		expect(merged.doc).toEqual(schema.nodeFromJSON(incoming).toJSON());
	});
});
