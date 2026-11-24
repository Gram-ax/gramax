import MdParser from "./MdParser";

describe("MdParser разбирает тире и стрелочки", () => {
	describe("тире", () => {
		const str = `-- --- d--- \\--  --d d--d d-- \n-- \n\\--`;
		const parsedStr = `— --- d--- \\--  —d d—d d— \n— \n\\--`;

		test("preParse", () => {
			expect(new MdParser().preParse(str)).toEqual(parsedStr);
		});

		test("backParse", () => {
			expect(new MdParser().backParse(parsedStr)).toEqual(str);
		});
	});

	describe("стрелочки", () => {
		const str = `--> -> \\-> -->d-> \n--> ->`;
		const parsedStr = `--> → \\-> -->d→ \n--> →`;

		test("preParse", () => {
			expect(new MdParser().preParse(str)).toEqual(parsedStr);
		});

		test("backParse", () => {
			expect(new MdParser().backParse(parsedStr)).toEqual(str);
		});
	});

	describe("одиночный дефис остаётся дефисом", () => {
		const cases = [
			"текст - текст",
			"слово-слово",
			"2020-2021",
			"- пункт списка",
			"-",
			"а - б - в",
			"--- разделитель",
			"a --- b",
			"a ---- b",
		];

		test.each(cases)("preParse не трогает %j", (str) => {
			expect(new MdParser().preParse(str)).toEqual(str);
		});
	});

	describe("круговой путь не теряет данные", () => {
		const cases = [
			"текст - текст",
			"a -- b",
			"a --- b",
			"A --> B",
			"A --> B --> C",
			"A -> B",
			"A---->B",
			"a --->b",
			"graph TD;\n    A-->B;\n    A---C;\n    B-- текст ---C;",
		];

		test.each(cases)("%j переживает preParse и backParse", (str) => {
			const parser = new MdParser();
			expect(parser.backParse(parser.preParse(str))).toEqual(str);
		});
	});
});
