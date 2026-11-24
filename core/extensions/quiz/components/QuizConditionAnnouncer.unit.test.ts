import t from "@ext/localization/locale/translate";
import { describeVisibilityChange } from "./QuizConditionAnnouncer";

const snapshot = (entries: [string, string, string][]) =>
	JSON.stringify(entries.map(([id, title, options]) => [id, { title, options }]));

describe("describeVisibilityChange", () => {
	test("names shown and hidden questions", () => {
		const before = snapshot([
			["city", "Город", "msk,kzn"],
			["why", "Почему?", "w"],
		]);
		const after = snapshot([
			["city", "Город", "msk,kzn"],
			["office", "Офис", "o1"],
		]);

		expect(describeVisibilityChange(before, after)).toBe(
			`${t("quiz.condition.announce.shown", { titles: "«Офис»" })} ${t("quiz.condition.announce.hidden", {
				titles: "«Почему?»",
			})}`,
		);
	});

	test("names questions whose options changed", () => {
		const before = snapshot([["office", "Офис", "o1,o2"]]);
		const after = snapshot([["office", "Офис", "o3"]]);

		expect(describeVisibilityChange(before, after)).toBe(
			t("quiz.condition.announce.options", { titles: "«Офис»" }),
		);
	});

	test("says nothing when nothing changed", () => {
		const same = snapshot([["city", "Город", "msk"]]);
		expect(describeVisibilityChange(same, same)).toBe("");
	});
});
