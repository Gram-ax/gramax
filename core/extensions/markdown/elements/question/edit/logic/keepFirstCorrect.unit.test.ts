import { keepFirstCorrect } from "./keepFirstCorrect";

describe("keepFirstCorrect", () => {
	test("leaves only the first true", () => {
		expect(keepFirstCorrect([false, true, true])).toEqual([false, true, false]);
	});
	test("keeps null answers null and a single true as is", () => {
		expect(keepFirstCorrect([null, null])).toEqual([null, null]);
		expect(keepFirstCorrect([true, false])).toEqual([true, false]);
	});
});
