import { colorWordLayout } from "@ext/markdown/elements/color/word/color";
import type { AddOptionsWord } from "@ext/wordExport/options/WordTypes";
import { createContent } from "@ext/wordExport/TextWordGenerator";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import type { JSONContent } from "@tiptap/core";

const renderColor = async (color: string, outer: AddOptionsWord = {}) => {
	let passed: AddOptionsWord;
	const state = {
		renderInline: async (_tag: JSONContent, addOptions: AddOptionsWord) => {
			passed = addOptions;
			return [await createContent("error", addOptions)];
		},
	} as unknown as WordSerializerState;
	const tag: JSONContent = { type: "color", attrs: { color }, content: [{ type: "text", text: "error" }] };

	await colorWordLayout({ state, tag, addOptions: outer, wordRenderContext: undefined });
	return passed.color;
};

describe("colorWordLayout", () => {
	it("exports a CSS color name as hex instead of failing the whole export", async () => {
		await expect(renderColor("red")).resolves.toBe("FF0000");
	});

	it("keeps a 6-digit hex color", async () => {
		await expect(renderColor("#E5484D")).resolves.toBe("E5484D");
	});

	it("expands a 3-digit hex color", async () => {
		await expect(renderColor("#f80")).resolves.toBe("FF8800");
	});

	it("converts an rgb() color", async () => {
		await expect(renderColor("rgb(229, 72, 77)")).resolves.toBe("E5484D");
	});

	it("drops a color Word cannot show and exports the text uncolored", async () => {
		await expect(renderColor("var(--color-primary)")).resolves.toBeUndefined();
	});

	it("does not take an Object.prototype key for a color name", async () => {
		await expect(renderColor("constructor")).resolves.toBeUndefined();
		await expect(renderColor("__proto__")).resolves.toBeUndefined();
	});

	it("keeps the enclosing color when the inner one cannot be shown", async () => {
		await expect(renderColor("var(--color-primary)", { color: "E5484D" })).resolves.toBe("E5484D");
	});
});
