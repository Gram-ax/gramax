import { uniqueOptionLabels } from "./uniqueOptionLabels";

describe("uniqueOptionLabels", () => {
	test("repeated titles get a number, ignoring case and spaces", () => {
		expect(uniqueOptionLabels(["Москва", "Казань", "москва ", "Москва"])).toEqual([
			"Москва",
			"Казань",
			"москва (2)",
			"Москва (3)",
		]);
	});

	test("distinct titles stay as they are", () => {
		expect(uniqueOptionLabels(["Кредитование", "Комплаенс"])).toEqual(["Кредитование", "Комплаенс"]);
	});
});
