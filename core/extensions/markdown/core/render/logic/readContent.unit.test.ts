import { readNode } from "@ext/markdown/core/render/logic/readContent";

describe("readNode", () => {
	test("keeps a paragraph whose only content is a variable", () => {
		const paragraph = {
			type: "paragraph",
			content: [{ type: "variable", attrs: { markupAttrs: { name: "$product" }, value: "Gramax" } }],
		};

		expect(readNode(paragraph)).toEqual([{ type: "paragraph", attrs: {}, content: paragraph.content }]);
	});

	test("lets a paragraph whose only content is a component stand for that component", () => {
		const kbd = { type: "kbd", attrs: { markupAttrs: { text: "Esc" }, text: "Esc" } };

		expect(readNode({ type: "paragraph", content: [kbd] })).toEqual([{ type: "kbd", attrs: { text: "Esc" } }]);
	});
});
