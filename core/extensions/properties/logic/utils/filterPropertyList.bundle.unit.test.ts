/**
 * `filterPropertyList` needs one predicate — «похож ли текст на markdown» — and used to reach it through
 * `handlePasteMarkdown`, which imports `Parser`, which imports the Markdoc barrel. The barrel builds
 * `new Tokenizer` at module scope, so nothing can be shaken out of it: a filter over a property list pulled
 * markdown-it, the parser, the schema, the tags and the validator behind it.
 *
 * The predicate now lives next to the rules it reads. The barrel is mocked to throw when evaluated, so
 * moving it back — or reaching it by some other road from here — fails this suite instead of quietly
 * growing every bundle this list is part of.
 */
jest.mock("@ext/markdown/core/render/logic/Markdoc", () => {
	throw new Error("filterPropertyList must not load the Markdoc barrel");
});

import { filterPropertyList } from "@ext/properties/logic/utils/filterPropertyList";
import type { Property } from "@ext/properties/models";

describe("Property list filter", () => {
	const property = (value: string): Property =>
		({ name: "note", type: "text", value: [value] }) as unknown as Property;

	it("Keeps a plain value without loading the Markdoc barrel", () => {
		expect(filterPropertyList(property("обычное значение"))).toBe(true);
	});

	it("Drops a value that is markdown", () => {
		expect(filterPropertyList(property("## заголовок"))).toBe(false);
	});
});
