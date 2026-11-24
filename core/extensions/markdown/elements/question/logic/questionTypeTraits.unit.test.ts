import {
	canToggleMultiple,
	getAnswerType,
	hasOptions,
	isMultiple,
	isSingleChoice,
	supportsMultiple,
	supportsRange,
} from "./questionTypeTraits";

describe("questionTypeTraits", () => {
	test("answer type follows the question type and multiple", () => {
		expect(getAnswerType("one")).toBe("radio");
		expect(getAnswerType("many")).toBe("checkbox");
		expect(getAnswerType("select")).toBe("radio");
		expect(getAnswerType("select", true)).toBe("checkbox");
		expect(getAnswerType("text")).toBe("text");
		expect(getAnswerType("date")).toBe("date");
		expect(getAnswerType("user")).toBe("user");
		expect(getAnswerType("user", true)).toBe("user");
	});

	test("only one, many and select have options", () => {
		expect(["one", "many", "select"].every((t) => hasOptions(t as never))).toBe(true);
		expect(["text", "date", "user"].some((t) => hasOptions(t as never))).toBe(false);
	});

	test("single choice is one, or select without multiple", () => {
		expect(isSingleChoice("one")).toBe(true);
		expect(isSingleChoice("select")).toBe(true);
		expect(isSingleChoice("select", true)).toBe(false);
		expect(isSingleChoice("many")).toBe(false);
	});

	test("multiple is supported by select and user only", () => {
		expect(supportsMultiple("select")).toBe(true);
		expect(supportsMultiple("user")).toBe(true);
		expect(supportsMultiple("one")).toBe(false);
		expect(supportsMultiple("date")).toBe(false);
	});

	test("answer options (one/many), list and employee can toggle multiple", () => {
		expect(["one", "many", "select", "user"].every((t) => canToggleMultiple(t as never))).toBe(true);
		expect(["text", "date"].some((t) => canToggleMultiple(t as never))).toBe(false);
	});

	test("multiple is many, or select/user with the multiple attribute", () => {
		expect(isMultiple("many")).toBe(true);
		expect(isMultiple("one")).toBe(false);
		expect(isMultiple("one", true)).toBe(false);
		expect(isMultiple("select", true)).toBe(true);
		expect(isMultiple("user")).toBe(false);
	});

	test("only a date can be a period", () => {
		expect(supportsRange("date")).toBe(true);
		expect(["one", "many", "select", "text", "user"].some((t) => supportsRange(t as never))).toBe(false);
	});
});
