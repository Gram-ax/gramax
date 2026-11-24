import collectComments from "@ext/git/core/Diff/logic/commentsDiff/collectComments";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

const schema = getSchema();
const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });
const commented = (text: string, id: string) => ({
	type: "paragraph",
	content: [{ type: "text", text, marks: [{ type: "comment", attrs: { id } }] }],
});
const plain = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("collectComments", () => {
	it("finds a comment on a top level paragraph", () => {
		expect(collectComments(doc([plain("Первый"), commented("Второй", "c1")]))).toEqual({ c1: { from: 9, to: 14 } });
	});

	it("finds a comment inside a list item", () => {
		const tree = doc([
			{
				type: "bulletList",
				content: [{ type: "listItem", attrs: { isTaskItem: null }, content: [commented("Пункт", "c1")] }],
			},
		]);

		expect(Object.keys(collectComments(tree))).toEqual(["c1"]);
	});

	it("spans a comment across several text nodes", () => {
		const tree = doc([
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "Начало ", marks: [{ type: "comment", attrs: { id: "c1" } }] },
					{ type: "text", text: "и конец", marks: [{ type: "comment", attrs: { id: "c1" } }] },
				],
			},
		]);

		expect(collectComments(tree)).toEqual({ c1: { from: 1, to: 14 } });
	});

	it("finds a comment on an image", () => {
		const image = { type: "image", attrs: { src: "./a.png", comment: { id: "c1" } } };

		expect(collectComments(doc([plain("Первый"), image]))).toEqual({ c1: { from: 8, to: 8 } });
	});

	it("returns nothing when there are no comments", () => {
		expect(collectComments(doc([plain("Первый")]))).toEqual({});
	});
});
