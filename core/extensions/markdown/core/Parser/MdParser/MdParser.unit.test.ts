import MdParser from "./MdParser";

describe("Formula delimiters in prices", () => {
	const parser = () =>
		new MdParser({ tags: { formula: { render: "Formula", attributes: { content: { type: String } } } } });

	test.each([
		"Отдельную опцию AI за $10 отменили. Business стоит от $20 за место или $24 помесячно. Доступны `Auto` и пакеты от $10 за 1 000 кредитов.",
		"Prices: $10, $20 and $24.",
		"2. **Notion AI включен в Business и ограничен кредитами.** Отдельную опцию AI за $10 отменили. На ноябрь 2026 года Business стоит от $20 за место в месяц при годовой оплате или $24 помесячно. На участника доступны 1 500 Standard credits для `Auto` и 500 Select credits для ручного выбора модели и личных Custom Agents ([правила квот](https://www.notion.so/help/manage-your-ai-credits), [функции кредитов](https://www.notion.so/help/standard-select-and-notion-credits-eligible-features)). Остаток сгорает; дополнительные пакеты стоят от $10 за 1 000 кредитов ([справка](https://www.notion.so/help/what-are-notion-credits)).",
	])("keeps prices as text: %s", (markdown) => {
		expect(parser().preParse(markdown)).toBe(markdown);
	});

	test("still recognizes numeric formulas beside prices", () => {
		expect(parser().preParse("Price $20; formula $2+2$.")).toBe(
			'Price $20; formula {%formula content="$2+2$" /%}.',
		);
	});
});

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
