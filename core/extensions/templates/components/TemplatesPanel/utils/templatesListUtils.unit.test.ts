import type { JSONContent } from "@tiptap/core";
import { filterTemplates, getTemplateDescription } from "./templatesListUtils";

const templates = [
	{ id: "first", title: "Getting Started", description: "Installation guide" },
	{ id: "second", title: "API Reference", description: "Available endpoints" },
	{ id: "empty", title: null, description: undefined },
];

describe("filterTemplates", () => {
	it("matches a title without regard to case", () => {
		expect(filterTemplates(templates, "GETTING")).toEqual([templates[0]]);
	});

	it("matches a description without regard to case", () => {
		expect(filterTemplates(templates, "endpoints")).toEqual([templates[1]]);
	});

	it("returns every template for an empty query", () => {
		expect(filterTemplates(templates, "")).toEqual(templates);
	});

	it("handles missing titles and descriptions", () => {
		expect(filterTemplates(templates, "missing")).toEqual([]);
	});
});

describe("getTemplateDescription", () => {
	it("extracts text from nested reader nodes in order", () => {
		const content: JSONContent[] = [
			{
				type: "p",
				content: [
					{ type: "text", text: "First" },
					{ type: "strong", content: [{ type: "text", text: "second" }] },
				],
			},
			{ type: "text", text: "third" },
		];

		expect(getTemplateDescription(content)).toBe("First second third");
	});

	it("extracts text from nested JSONContent", () => {
		const content: JSONContent = {
			type: "doc",
			content: [
				{ type: "paragraph", content: [{ type: "text", text: "First JSON" }] },
				{ type: "paragraph", content: [{ type: "text", text: "second JSON" }] },
			],
		};

		expect(getTemplateDescription(content)).toBe("First JSON second JSON");
	});

	it("skips null among the nodes", () => {
		const content = [
			{ type: "p", content: [{ type: "text", text: "Reader text" }] },
			{ type: "paragraph", content: [{ type: "text", text: "JSON text" }] },
			null,
		];

		expect(getTemplateDescription(content)).toBe("Reader text JSON text");
	});

	it("returns an empty string for null and empty content", () => {
		expect(getTemplateDescription(null)).toBe("");
		expect(getTemplateDescription([])).toBe("");
	});

	it("normalizes repeated whitespace and trims the preview", () => {
		expect(
			getTemplateDescription([
				{ type: "text", text: "  First\n\t" },
				{ type: "span", content: [{ type: "text", text: " second   text " }] },
			]),
		).toBe("First second text");
	});
});
