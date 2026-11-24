import { expandQueryBySynonyms, MAX_QUERY_VARIANTS } from "./expandQueryBySynonyms";

const groups = [
	["ЭДО", "электронный документооборот"],
	["вклад", "депозит", "накопительный счет"],
	["карта", "пластик"],
];

describe("expandQueryBySynonyms", () => {
	it("gives only the typed query when there is no dictionary or no word of it in the query", () => {
		expect(expandQueryBySynonyms("перевод", groups)).toEqual(["перевод"]);
		expect(expandQueryBySynonyms("вклад", undefined)).toEqual(["вклад"]);
		expect(expandQueryBySynonyms("вклад", [])).toEqual(["вклад"]);
	});

	it("puts the other words of the group in place of the word of the query", () => {
		expect(expandQueryBySynonyms("вклад", groups)).toEqual(["вклад", "депозит", "накопительный счет"]);
		expect(expandQueryBySynonyms("условия вклад для физлиц", groups)).toEqual([
			"условия вклад для физлиц",
			"условия депозит для физлиц",
			"условия накопительный счет для физлиц",
		]);
	});

	it("does not mind case, the letter ё or spaces", () => {
		expect(expandQueryBySynonyms("  эдо  ", groups)).toEqual(["  эдо  ", "электронный документооборот"]);
		expect(expandQueryBySynonyms("Ёлка", [["елка", "ель"]])).toEqual(["Ёлка", "ель"]);
	});

	it("takes a word with a short ending for the dictionary word and a shorter word for none", () => {
		expect(expandQueryBySynonyms("вклады", groups)).toContain("депозит");
		expect(expandQueryBySynonyms("вкладчик", groups)).toEqual(["вкладчик"]);
		expect(expandQueryBySynonyms("дох", [["доходность", "прибыль"]])).toEqual(["дох"]);
	});

	it("finds a phrase of the dictionary in the query", () => {
		expect(expandQueryBySynonyms("подключить электронный документооборот", groups)).toEqual([
			"подключить электронный документооборот",
			"подключить ЭДО",
		]);
	});

	it("expands every word of the query that is in the dictionary, one at a time", () => {
		expect(expandQueryBySynonyms("карта вклад", [groups[2], groups[1]])).toEqual([
			"карта вклад",
			"пластик вклад",
			"карта депозит",
			"карта накопительный счет",
		]);
	});

	it("keeps the number of variants down", () => {
		const big = [Array.from({ length: 50 }, (_, i) => `слово${i}`)];

		expect(expandQueryBySynonyms("слово0", big)).toHaveLength(MAX_QUERY_VARIANTS);
	});
});
