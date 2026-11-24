import trimLineEnds from "@ext/markdown/core/edit/logic/Formatter/Utils/trimLineEnds";

const md = (...lines: string[]) => lines.join("\n");

describe("Whitespace at the end of a line", () => {
	test("prose loses it", () => {
		expect(trimLineEnds(md("Абзац.  ", "Ещё абзац.\t"))).toEqual(md("Абзац.", "Ещё абзац."));
	});

	test("a line of nothing but the indentation of a container loses it", () => {
		expect(trimLineEnds(md("<note>", "  Текст.", "  ", "  Ещё.", "</note>"))).toEqual(
			md("<note>", "  Текст.", "", "  Ещё.", "</note>"),
		);
	});

	test("a line inside a fenced code block keeps it", () => {
		const article = md("```", "value  ", "next\t", "```");
		expect(trimLineEnds(article)).toEqual(article);
	});

	test("a blank line inside a fenced code block loses it", () => {
		expect(trimLineEnds(md("<note>", "  ```", "  value", "  ", "  next", "  ```", "</note>"))).toEqual(
			md("<note>", "  ```", "  value", "", "  next", "  ```", "</note>"),
		);
	});

	test("the fence markers themselves lose it", () => {
		expect(trimLineEnds(md("```ts  ", "value", "```  "))).toEqual(md("```ts", "value", "```"));
	});

	test("a shorter run of backticks inside a longer fence does not close it", () => {
		const article = md("````", "```  ", "value  ", "````");
		expect(trimLineEnds(article)).toEqual(md("````", "```  ", "value  ", "````"));
	});

	test("a line holding a list marker and nothing else keeps the space that makes it a marker", () => {
		const article = md("*  ", "-  ", "1.  ", "+  ");
		expect(trimLineEnds(article)).toEqual(article);
	});

	test("a line holding a marker with content loses it", () => {
		expect(trimLineEnds(md("*  Ячейка  ", "*  "))).toEqual(md("*  Ячейка", "*  "));
	});

	test("an indented empty item keeps its marker space too", () => {
		const article = md("<note>", "  *  ", "</note>");
		expect(trimLineEnds(article)).toEqual(article);
	});

	test("a fence of tildes is not closed by backticks", () => {
		expect(trimLineEnds(md("~~~", "```  ", "~~~", "после  "))).toEqual(md("~~~", "```  ", "~~~", "после"));
	});
});
