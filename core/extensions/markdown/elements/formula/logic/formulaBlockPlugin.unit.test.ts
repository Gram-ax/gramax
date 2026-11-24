import type { Schemes } from "@ext/markdown/core/Parser/Parser";
import { Tokenizer } from "@ext/markdown/core/render/logic/Markdoc";

const types = (tokenizer: Tokenizer, markdown: string) => tokenizer.tokenize(markdown).map((token) => token.type);

describe("formulaBlockPlugin", () => {
	test("a reader with the formula tag reads a `$$` block as a formula", () => {
		const tags = {
			formula: { selfClosing: true, attributes: { content: { type: String } } },
		} as unknown as Schemes["tags"];
		expect(types(new Tokenizer({ linkify: false }, tags), "$$\nE = mc^2\n$$")).toEqual(["tag"]);
	});

	test("a reader without it, as in chat answers and OpenAPI descriptions, keeps the block as text", () => {
		expect(types(new Tokenizer({ linkify: false }), "$$\nE = mc^2\n$$")).toEqual([
			"paragraph_open",
			"inline",
			"paragraph_close",
		]);
	});
});
