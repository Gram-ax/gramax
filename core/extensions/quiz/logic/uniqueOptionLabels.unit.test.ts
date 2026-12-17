import { findRepeatedLabels, uniqueOptionLabels } from "./uniqueOptionLabels";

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

describe("findRepeatedLabels", () => {
	test("flags every copy of a repeated title, ignoring case and spaces", () => {
		expect(findRepeatedLabels(["5", "Москва", " 5", "москва", "7"])).toEqual([true, true, true, true, false]);
	});

	test("empty titles are not repeats of each other", () => {
		expect(findRepeatedLabels(["", " ", "а"])).toEqual([false, false, false]);
	});
});
