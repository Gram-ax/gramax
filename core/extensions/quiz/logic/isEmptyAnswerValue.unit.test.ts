import { isEmptyAnswerValue } from "./isEmptyAnswerValue";

describe("isEmptyAnswerValue", () => {
	it.each([false, "", null, undefined, []])("treats %p as no answer", (value) => {
		expect(isEmptyAnswerValue(value)).toBe(true);
	});

	it.each([true, "text", 0, [{ email: "i@test.com" }]])("treats %p as an answer", (value) => {
		expect(isEmptyAnswerValue(value)).toBe(false);
	});
});
