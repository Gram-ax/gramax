// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import type { NumericSettings } from "@ext/markdown/elements/question/types";
import { getValidationError } from "./fieldFormat";
import { formatNumericValue, numericValueSchema, parseNumberInput, resolveNumericSettings } from "./numericAnswer";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: { limit?: string }) => (values?.limit ? `${key}:${values.limit}` : key),
}));

const errorOf = (value: number, settings: NumericSettings) => getValidationError(numericValueSchema(settings), value);

describe("parseNumberInput", () => {
	test.each([
		["12", 12],
		["-3", -3],
		["2.5", 2.5],
		["2,5", 2.5],
		[" 7 ", 7],
	])("%p is the number %p", (text, expected) => {
		expect(parseNumberInput(text)).toBe(expected);
	});

	test.each(["12а", "", "1e3", "2,", ",5", "1 000", "--1"])("%p is not a number", (text) => {
		expect(parseNumberInput(text)).toBeNull();
	});
});

describe("numericValueSchema", () => {
	test("the error table of the story", () => {
		expect(errorOf(0, { min: 1 })).toBe("quiz.number.errors.min:1");
		expect(errorOf(150, { max: 99 })).toBe("quiz.number.errors.max:99");
		expect(errorOf(7, { step: 5 })).toBe("quiz.number.errors.step:5");
		expect(errorOf(Number.NaN, {})).toBe("quiz.number.errors.not-a-number");
	});

	test("accepts values inside the limits and on the step", () => {
		expect(errorOf(1, { min: 1, max: 99 })).toBeNull();
		expect(errorOf(99, { min: 1, max: 99 })).toBeNull();
		expect(errorOf(10, { step: 5 })).toBeNull();
		expect(errorOf(0.3, { step: 0.1 })).toBeNull();
	});

	test("counts the step from the minimum", () => {
		expect(errorOf(3, { min: 1, step: 2 })).toBeNull();
		expect(errorOf(4, { min: 1, step: 2 })).toBe("quiz.number.errors.step:2");
	});
});

test("a slider without settings gets the default range", () => {
	expect(resolveNumericSettings("slider", { unit: "ч" })).toEqual({ min: 0, max: 10, step: 1, unit: "ч" });
	expect(resolveNumericSettings("number", { unit: "лет" })).toEqual({ unit: "лет", step: undefined });
});

describe("a scale size outside its limits is not applied", () => {
	test.each([
		[{ min: 1, max: 888 }, 5],
		[{ min: 0, max: 11 }, 5],
		[{ min: 1, max: 2 }, 5],
		[{ min: 0, max: 10 }, 10],
		[{ min: 1, max: 3 }, 3],
	])("a scale with %p ends at %p", (settings, max) => {
		expect(resolveNumericSettings("scale", settings).max).toBe(max);
	});

	test.each([
		[888, 5],
		[11, 5],
		[2, 5],
		[4.5, 5],
		[3, 3],
		[10, 10],
	])("a rating of %p shows %p icons", (size, max) => {
		expect(resolveNumericSettings("rating", { max: size }).max).toBe(max);
	});

	test.each([
		[8, 20, 1, 5],
		[-1000, 888, 1, 5],
		[8, 10, 1, 10],
		[0, 888, 0, 5],
		[0, 10, 0, 10],
	])("a scale from %p to %p is applied as %p–%p", (min, max, appliedMin, appliedMax) => {
		expect(resolveNumericSettings("scale", { min, max })).toMatchObject({ min: appliedMin, max: appliedMax });
	});

	test("answers are checked against the applied size", () => {
		const settings = resolveNumericSettings("rating", { max: 888 });
		expect(errorOf(400, settings)).toBe("quiz.number.errors.max:5");
	});
});

test("a number ignores a step left in the markdown", () => {
	expect(numericValueSchema(resolveNumericSettings("number", { step: 5 })).safeParse(7).success).toBe(true);
});

test("a value is formatted with its unit", () => {
	expect(formatNumericValue(12, "лет")).toMatch(/^12 лет$/);
	expect(formatNumericValue(6)).toBe("6");
});
