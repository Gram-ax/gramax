import { findRepeatedSynonyms, normalizeSynonym, toStoredGroups } from "./normalizeSynonym";

describe("normalizeSynonym", () => {
	it("trims, lowercases, turns ё into е and collapses spaces", () => {
		expect(normalizeSynonym("  Ёлка   Новогодняя ")).toBe("елка новогодняя");
	});

	it("finds a word that stands in two groups however it is written", () => {
		expect(
			findRepeatedSynonyms([
				["вклад", "Депозит"],
				[" депозит ", "взнос"],
			]),
		).toEqual(new Set(["депозит"]));
	});

	it("does not take a repeat inside one group for a word in two groups", () => {
		expect(findRepeatedSynonyms([["вклад", "ВКЛАД"], ["карта"]]).size).toBe(0);
	});

	it("stores words normalized and drops repeats and empty groups", () => {
		expect(toStoredGroups([["Вклад", "вклад", " "], [], ["Ёж"]])).toEqual([["вклад"], ["еж"]]);
	});
});
