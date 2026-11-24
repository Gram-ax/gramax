import type { JSONContent } from "@tiptap/core";
import extractDescriptionFromEditTree from "./extractDescriptionFromEditTree";

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text: value, marks });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

describe("extractDescriptionFromEditTree", () => {
	test("takes the first paragraph and skips the headings before it", () => {
		const tree = doc(
			{ type: "heading", attrs: { level: 2 }, content: [text("Step 1")] },
			paragraph(text("Prepare the template.")),
			paragraph(text("Then upload it.")),
		);

		expect(extractDescriptionFromEditTree(tree)).toBe("Prepare the template.");
	});

	test("prefers a paragraph of the article itself to one inside a note above it", () => {
		const tree = doc(
			{ type: "note", content: [paragraph(text("Available in Enterprise only."))] },
			paragraph(text("The portal publishes catalogs for readers.")),
		);

		expect(extractDescriptionFromEditTree(tree)).toBe("The portal publishes catalogs for readers.");
	});

	test("takes the first list item when the article has no paragraph of its own", () => {
		const tree = doc({
			type: "orderedList",
			content: [{ type: "listItem", content: [paragraph(text("Publish your catalog."))] }],
		});

		expect(extractDescriptionFromEditTree(tree)).toBe("Publish your catalog.");
	});

	test("never takes a table cell", () => {
		const tree = doc({
			type: "table",
			content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraph(text("Parameter"))] }] }],
		});

		expect(extractDescriptionFromEditTree(tree)).toBe("");
	});

	test("skips a paragraph that holds only an image", () => {
		const tree = doc(paragraph({ type: "inlineImage", attrs: { src: "./a.png" } }), paragraph(text("Caption.")));

		expect(extractDescriptionFromEditTree(tree)).toBe("Caption.");
	});

	test("joins marked text without adding spaces and parts words at a line break", () => {
		const tree = doc(
			paragraph(
				text("Open "),
				text("Settings", [{ type: "strong" }]),
				text(", then"),
				{ type: "br" },
				text("save."),
			),
		);

		expect(extractDescriptionFromEditTree(tree)).toBe("Open Settings, then save.");
	});

	test("cuts a long paragraph at a word boundary within 160 characters", () => {
		const sentence = "Catalogs and articles created in Gramax can be published as a standalone site for readers. ";
		const description = extractDescriptionFromEditTree(doc(paragraph(text(sentence.repeat(3)))));

		expect(description.length).toBeLessThanOrEqual(160);
		expect(description).toBe(
			"Catalogs and articles created in Gramax can be published as a standalone site for readers. Catalogs and articles created in Gramax can be published as a…",
		);
	});

	test("is empty for an article without text", () => {
		expect(extractDescriptionFromEditTree(doc())).toBe("");
		expect(extractDescriptionFromEditTree(null)).toBe("");
	});
});
