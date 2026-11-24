import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import besideConflict from "@ext/markdown/elements/gapParagraph/besideConflict";
import { isValidPos } from "@ext/markdown/elements/gapParagraph/utils";

const schema = getSchema();
const paragraph = (text: string) => ({ content: [{ text, type: "text" }], type: "paragraph" });
const side = (type: string, kind: string, text: string) => ({
	attrs: { kind, label: "", raw: text },
	content: [paragraph(text)],
	type,
});

const doc = schema.nodeFromJSON({
	content: [
		paragraph("Before"),
		{
			attrs: { raw: "conflict", resolution: null },
			content: [
				side("gitConflictMineSide", "mine", "Mine"),
				side("gitConflictIncomingSide", "incoming", "Incoming"),
			],
			type: "gitConflict",
		},
		paragraph("After"),
	],
	type: "doc",
});

const conflictStart = doc.firstChild.nodeSize;

describe("besideConflict", () => {
	test("the gap above a conflict belongs to the conflict", () => {
		expect(besideConflict(doc.resolve(conflictStart))).toBe(true);
	});

	test("the gap below a conflict stays available", () => {
		expect(besideConflict(doc.resolve(conflictStart + doc.child(1).nodeSize))).toBe(false);
	});

	test("a position inside a side of the conflict belongs to it", () => {
		expect(besideConflict(doc.resolve(conflictStart + 2))).toBe(true);
	});

	test("an ordinary gap between paragraphs does not", () => {
		const plain = schema.nodeFromJSON({ content: [paragraph("One"), paragraph("Two")], type: "doc" });
		expect(besideConflict(plain.resolve(plain.firstChild.nodeSize))).toBe(false);
	});

	test("the click above a conflict gets no paragraph, the one between images still does", () => {
		const image = schema.nodes.image.create({ src: "a.png" }).toJSON();
		const images = schema.nodeFromJSON({ content: [image, image], type: "doc" });

		expect(isValidPos(doc.resolve(conflictStart))).toBe(false);
		expect(isValidPos(images.resolve(images.firstChild.nodeSize))).toBe(true);
	});
});
