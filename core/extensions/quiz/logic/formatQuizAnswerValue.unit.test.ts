import { formatQuizAnswerValue, formatRanking, formatTextFields } from "./formatQuizAnswerValue";

const browserDate = (year: number, month: number, day: number) =>
	new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "2-digit", year: "numeric" }).format(
		new Date(year, month, day),
	);

describe("formatQuizAnswerValue", () => {
	test("date, employees and text are shown as text; options are not", () => {
		expect(formatQuizAnswerValue("date", "2026-10-09")).toBe(browserDate(2026, 9, 9));
		expect(
			formatQuizAnswerValue("user", [
				{ name: "Иванов Иван", email: "ivanov@rshb.ru" },
				{ name: "Петрова Анна", email: "petrova@rshb.ru" },
			]),
		).toBe("Иванов Иван <ivanov@rshb.ru>, Петрова Анна <petrova@rshb.ru>");
		expect(formatQuizAnswerValue("text", "ответ")).toBe("ответ");
		expect(formatQuizAnswerValue("radio", true)).toBeNull();
	});

	test("empty or malformed date and non-array user give null", () => {
		expect(formatQuizAnswerValue("date", "")).toBeNull();
		expect(formatQuizAnswerValue("date", "not-a-date")).toBeNull();
		expect(formatQuizAnswerValue("date", false)).toBeNull();
		expect(formatQuizAnswerValue("user", false)).toBeNull();
	});

	test("a period is shown as two dates", () => {
		expect(formatQuizAnswerValue("date", "2026-10-09/2026-10-15")).toBe(
			`${browserDate(2026, 9, 9)} — ${browserDate(2026, 9, 15)}`,
		);
	});

	test("number and slider are shown with the unit", () => {
		expect(formatQuizAnswerValue("number", 12, { unit: "лет" })).toBe("12 лет");
		expect(formatQuizAnswerValue("slider", 6, { unit: "ч" })).toBe("6 ч");
		expect(formatQuizAnswerValue("number", 9)).toBe("9");
		expect(formatQuizAnswerValue("number", false)).toBeNull();
	});

	test("scale is the chosen number, rating is out of the star count", () => {
		expect(formatQuizAnswerValue("scale", 9)).toBe("9");
		expect(formatQuizAnswerValue("rating", 4, { max: 5 })).toMatch(/^4 \S+ 5$/);
		expect(formatQuizAnswerValue("rating", 4, { max: 888 })).toMatch(/^4 \S+ 5$/);
	});

	test("ranking is a numbered order", () => {
		const answers = [
			{ id: "credit", title: "Кредитование" },
			{ id: "compliance", title: "Комплаенс" },
			{ id: "retail", title: "Розничные продукты" },
		];
		expect(formatRanking(answers, { credit: 2, compliance: 1, retail: 3 })).toBe(
			"1. Комплаенс, 2. Кредитование, 3. Розничные продукты",
		);
		expect(formatRanking(answers, {})).toBeNull();
	});

	test("text fields are label: value pairs, empty ones skipped; a single plain field is just text", () => {
		const fields = [
			{ id: "city", label: "Город" },
			{ id: "street", label: "Улица" },
			{ id: "flat", label: "Кв." },
			{ id: "house", label: "Дом" },
		];
		expect(formatTextFields(fields, { city: "Химки", street: "Ленина", flat: " ", house: "5" })).toBe(
			"Город: Химки; Улица: Ленина; Дом: 5",
		);
		expect(formatTextFields([{ id: "a" }], { a: "ответ" })).toBe("ответ");
	});
});
