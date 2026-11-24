import { toOdometerChars } from "./toOdometerChars";

describe("toOdometerChars", () => {
	it("keys digits by their position from the right", () => {
		expect(toOdometerChars("9 900 ₽").map(({ key }) => key)).toEqual([
			"7:digit",
			"6: ",
			"5:digit",
			"4:digit",
			"3:digit",
			"2: ",
			"1:₽",
		]);
	});

	it("keeps the keys of the lower digits when the number grows", () => {
		const before = toOdometerChars("900").map(({ key }) => key);
		const after = toOdometerChars("1900").map(({ key }) => key);

		expect(after.slice(1)).toEqual(before);
	});

	it("parses digits and leaves other characters as they are", () => {
		expect(toOdometerChars("1,5")).toEqual([
			{ key: "3:digit", char: "1", digit: 1 },
			{ key: "2:,", char: ",", digit: null },
			{ key: "1:digit", char: "5", digit: 5 },
		]);
	});
});
