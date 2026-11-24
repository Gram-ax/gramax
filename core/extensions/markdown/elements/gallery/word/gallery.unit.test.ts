import { galleryWordLayout } from "@ext/markdown/elements/gallery/word/gallery";
import { MAX_WIDTH } from "@ext/wordExport/options/wordExportSettings";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import type { JSONContent } from "@tiptap/core";
import { Paragraph, Table } from "docx";

const image = (width: number, height: number): JSONContent => ({
	type: "image",
	attrs: { src: "./a.png", width: `${width}px`, height: `${height}px` },
});

const render = async (items: JSONContent[], title?: string) => {
	const widths: number[] = [];
	const state = {
		renderBlock: async (_: JSONContent, options: { maxPictureWidth: number }) => {
			widths.push(options.maxPictureWidth);
			return [new Paragraph({})];
		},
	} as unknown as WordSerializerState;

	const result = await galleryWordLayout({
		state,
		tag: { type: "gallery", attrs: { title }, content: items },
		addOptions: {},
		wordRenderContext: null,
	});
	return { result, widths };
};

describe("galleryWordLayout", () => {
	test("renders a single item at full width", async () => {
		const { result, widths } = await render([image(1600, 900)]);

		expect(widths).toEqual([MAX_WIDTH]);
		expect(result).toHaveLength(1);
	});

	test("puts side by side items into one borderless table row", async () => {
		const { result, widths } = await render([image(1000, 1000), image(1000, 1000)]);

		expect(result).toHaveLength(1);
		expect(result[0]).toBeInstanceOf(Table);
		expect(widths).toHaveLength(2);
		expect(widths[0] + widths[1]).toBeLessThan(MAX_WIDTH);
	});

	test("stacks rows one after another", async () => {
		const { result } = await render([image(1600, 900), image(1000, 1000), image(1000, 1000)]);

		expect(result.map((child) => child.constructor.name)).toEqual(["Paragraph", "Table"]);
	});

	test("adds the gallery caption after the items", async () => {
		const { result } = await render([image(1000, 1000)], "Шаги");

		expect(result).toHaveLength(2);
		expect(result[1]).toBeInstanceOf(Paragraph);
	});
});
