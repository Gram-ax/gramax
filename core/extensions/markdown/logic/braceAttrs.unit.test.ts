import { formatBraceAttrs, parseBraceAttrs } from "@ext/markdown/logic/braceAttrs";

describe("Markup in curly braces", () => {
	describe("reads name=value pairs", () => {
		test("a single pair", () => {
			expect(parseBraceAttrs("{scale=476px}")).toEqual({ scale: "476px" });
		});

		test("several pairs separated by spaces", () => {
			expect(parseBraceAttrs("{width=700px height=270px scale=476px}")).toEqual({
				width: "700px",
				height: "270px",
				scale: "476px",
			});
		});

		test("a quoted value keeps its spaces", () => {
			expect(parseBraceAttrs('{title="Схема обмена" scale=476px}')).toEqual({
				title: "Схема обмена",
				scale: "476px",
			});
		});

		test("a quote inside a quoted value", () => {
			expect(parseBraceAttrs('{title="Схема \\"обмена\\""}')).toEqual({ title: 'Схема "обмена"' });
		});

		test("single quotes work the same", () => {
			expect(parseBraceAttrs("{title='Схема обмена'}")).toEqual({ title: "Схема обмена" });
		});
	});

	describe("holds a size only when it holds pairs", () => {
		test("a word in braces is the text of the article", () => {
			expect(parseBraceAttrs("{примечание}")).toBeNull();
		});

		test("empty braces", () => {
			expect(parseBraceAttrs("{}")).toBeNull();
		});

		test("text without braces", () => {
			expect(parseBraceAttrs("scale=476px")).toBeNull();
		});

		test("nothing at all", () => {
			expect(parseBraceAttrs("")).toBeNull();
		});
	});

	describe("writes what it read", () => {
		test("values without spaces stay bare", () => {
			expect(formatBraceAttrs({ scale: "476px", float: "left" })).toBe("{scale=476px float=left}");
		});

		test("a value with spaces gets quotes", () => {
			expect(formatBraceAttrs({ title: "Схема обмена" })).toBe('{title="Схема обмена"}');
		});

		test("a quote inside a value is escaped", () => {
			expect(formatBraceAttrs({ title: 'Схема "обмена"' })).toBe('{title="Схема \\"обмена\\""}');
		});

		test("empty values are not written", () => {
			expect(formatBraceAttrs({ title: "", scale: null, float: undefined, width: "476px" })).toBe(
				"{width=476px}",
			);
		});

		test("nothing to write is an empty string", () => {
			expect(formatBraceAttrs({ title: "", scale: null })).toBe("");
		});

		test("numbers are written as they are", () => {
			expect(formatBraceAttrs({ scale: 50 })).toBe("{scale=50}");
		});
	});

	describe("survives a round trip", () => {
		const cases: Record<string, string | number>[] = [
			{ scale: "476px" },
			{ title: "Схема обмена", scale: "476px", float: "left" },
			{ title: 'Кавычки "внутри" заголовка' },
			{ title: "Двоеточие: и скобка } внутри" },
			{ scale: 50 },
		];

		for (const attrs of cases) {
			test(JSON.stringify(attrs), () => {
				const written = formatBraceAttrs(attrs);
				const expected = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
				expect(parseBraceAttrs(written)).toEqual(expected);
			});
		}
	});
});
