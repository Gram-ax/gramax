import { splitByQuery } from "./highlight";

describe("splitByQuery", () => {
	it("marks every case-insensitive match and keeps the original text", () => {
		const parts = splitByQuery("Быстрее искать быстрее", "БЫСТР");
		expect(parts.filter((part) => part.match).map((part) => part.text)).toEqual(["Быстр", "быстр"]);
		expect(parts.map((part) => part.text).join("")).toBe("Быстрее искать быстрее");
	});

	it("returns the whole text for an empty query", () => {
		expect(splitByQuery("abc", "  ")).toEqual([{ text: "abc", match: false }]);
	});
});
