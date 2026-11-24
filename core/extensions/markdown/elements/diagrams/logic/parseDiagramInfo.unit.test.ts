import parseDiagramInfo from "@ext/markdown/elements/diagrams/logic/parseDiagramInfo";

describe("Info string of a diagram fence", () => {
	describe("names the diagram", () => {
		test("the language alone", () => {
			expect(parseDiagramInfo("mermaid")).toEqual({ name: "mermaid", attrs: {} });
		});

		test("a kebab-case language keeps its hyphen", () => {
			expect(parseDiagramInfo("plant-uml")).toEqual({ name: "plant-uml", attrs: {} });
		});

		test("an empty info string names nothing", () => {
			expect(parseDiagramInfo("")).toEqual({ name: undefined, attrs: {} });
		});

		test("an undefined info string names nothing", () => {
			expect(parseDiagramInfo(undefined)).toEqual({ name: undefined, attrs: {} });
		});
	});

	describe("reads the markup in braces", () => {
		test("a title with spaces", () => {
			expect(parseDiagramInfo('mermaid {title="Схема обмена"}')).toEqual({
				name: "mermaid",
				attrs: { title: "Схема обмена" },
			});
		});

		test("width and float", () => {
			expect(parseDiagramInfo("mermaid {scale=476px float=left}")).toEqual({
				name: "mermaid",
				attrs: { scale: "476px", float: "left" },
			});
		});

		test("braces without a space before them", () => {
			expect(parseDiagramInfo("mermaid{scale=476px}")).toEqual({
				name: "mermaid",
				attrs: { scale: "476px" },
			});
		});
	});

	describe("reads the form Gramax used to write", () => {
		test("a title after a colon", () => {
			expect(parseDiagramInfo("mermaid:Схема обмена")).toEqual({
				name: "mermaid",
				attrs: { title: "Схема обмена" },
			});
		});

		test("a colon inside the title", () => {
			expect(parseDiagramInfo("mermaid:Схема: обмен")).toEqual({
				name: "mermaid",
				attrs: { title: "Схема: обмен" },
			});
		});

		test("a colon with nothing after it is not a title", () => {
			expect(parseDiagramInfo("mermaid:")).toEqual({ name: "mermaid", attrs: {} });
		});

		test("braces win over the old form", () => {
			expect(parseDiagramInfo('mermaid:Старый {title="Новый"}')).toEqual({
				name: "mermaid",
				attrs: { title: "Новый" },
			});
		});
	});

	describe("leaves alone what is not ours", () => {
		test("a language with its own params", () => {
			expect(parseDiagramInfo('js title="file.js"')).toEqual({ name: "js", attrs: {} });
		});
	});
});
