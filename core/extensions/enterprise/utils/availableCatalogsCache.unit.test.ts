import { readAvailableCatalogs, writeAvailableCatalogs } from "./availableCatalogsCache";

const guide = { name: "guide", repo: "docs/guide", branch: "main" };

describe("availableCatalogsCache", () => {
	test("serves an empty list before anything is written", () => {
		expect(readAvailableCatalogs("https://ges-a.example", "token")).toEqual([]);
	});

	test("reports a change only when the list differs from the cached one", () => {
		const gesUrl = "https://ges-b.example";

		expect(writeAvailableCatalogs(gesUrl, "token", [])).toBe(false);
		expect(writeAvailableCatalogs(gesUrl, "token", [guide])).toBe(true);
		expect(writeAvailableCatalogs(gesUrl, "token", [{ ...guide }])).toBe(false);
		expect(readAvailableCatalogs(gesUrl, "token")).toEqual([guide]);
	});

	test("does not serve another user's list", () => {
		writeAvailableCatalogs("https://ges-c.example", "token-a", [guide]);

		expect(readAvailableCatalogs("https://ges-c.example", "token-b")).toEqual([]);
	});

	test("does not serve another server's list for the same account", () => {
		writeAvailableCatalogs("https://ges-d.example", "token", [guide]);
		expect(readAvailableCatalogs("https://ges-e.example", "token")).toEqual([]);
		expect(readAvailableCatalogs("https://ges-d.example", "token")).toEqual([guide]);
	});
});
