// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { clampCorrectToRange } from "@ext/quiz/logic/clampCorrectToRange";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));

describe("clampCorrectToRange", () => {
	test("raises a correct value that fell below the new minimum", () => {
		expect(clampCorrectToRange("slider", { correctValue: 4, min: 0, max: 12 }, { min: 6 })).toEqual({
			correctValue: 6,
		});
	});

	test("lowers a correct value that rose above the new maximum", () => {
		expect(clampCorrectToRange("slider", { correctValue: 9 }, { max: 5 })).toEqual({ correctValue: 5 });
	});

	test("keeps a value that still fits", () => {
		expect(clampCorrectToRange("slider", { correctValue: 4 }, { max: 12 })).toEqual({});
	});

	test("snaps a value onto the new step grid", () => {
		expect(clampCorrectToRange("slider", { correctValue: 4, min: 0, max: 10 }, { step: 5 })).toEqual({
			correctValue: 5,
		});
		expect(clampCorrectToRange("slider", { correctValue: 4, min: 1 }, { max: 6, step: 2 })).toEqual({
			correctValue: 5,
		});
	});

	test("clamps the upper end of the correct range too", () => {
		expect(clampCorrectToRange("number", { correctValue: 2, correctMax: 40 }, { max: 20 })).toEqual({
			correctMax: 20,
		});
	});

	test("clears the value when the range is inverted", () => {
		expect(clampCorrectToRange("slider", { correctValue: 4, min: 0 }, { max: -3 })).toEqual({ correctValue: null });
	});

	test("ignores patches that do not touch the range", () => {
		expect(clampCorrectToRange("slider", { correctValue: 40 }, { unit: "кг" })).toEqual({});
	});

	test("does not override a correct value set by the same patch", () => {
		expect(clampCorrectToRange("slider", { correctValue: 40 }, { max: 5, correctValue: 3 })).toEqual({});
	});
});
