import { toSafeFrom } from "./safeFrom";

describe("toSafeFrom", () => {
	test("keeps a path of the portal, query included", () => {
		expect(toSafeFrom("/docs/cat/article?l=en&x=1", "/docs")).toBe("/docs/cat/article?l=en&x=1");
	});

	test("puts a path without the base path under it", () => {
		expect(toSafeFrom("/cat/article", "/docs")).toBe("/docs/cat/article");
	});

	test("does not take /docsify for a path under /docs", () => {
		expect(toSafeFrom("/docsify/a", "/docs")).toBe("/docs/docsify/a");
	});

	test("takes the address once more encoded, as the sign-in button sends it", () => {
		expect(toSafeFrom("%2Fdocs%2Fteam%2Fguide", "/docs")).toBe("/docs/team/guide");
		expect(toSafeFrom("%2Fdocs%2Fa%3Fl%3Den", "/docs")).toBe("/docs/a?l=en");
	});

	test("percent-encodes what a header cannot carry and keeps what is encoded", () => {
		expect(toSafeFrom("/docs/a?q=поиск", "/docs")).toBe("/docs/a?q=%D0%BF%D0%BE%D0%B8%D1%81%D0%BA");
		expect(toSafeFrom("/docs/a?q=%D0%BF", "/docs")).toBe("/docs/a?q=%D0%BF");
		expect(toSafeFrom("/docs/статья", "/docs")).toBe("/docs/%D1%81%D1%82%D0%B0%D1%82%D1%8C%D1%8F");
	});

	test("folds dot segments and keeps the result under the base path", () => {
		expect(toSafeFrom("/docs/a/../b?x=1", "/docs")).toBe("/docs/b?x=1");
		expect(toSafeFrom("/docs/../b", "/docs")).toBe("/docs/b");
	});

	test.each([
		undefined,
		"",
		"https://evil.example/x",
		"https%3A%2F%2Fevil.example",
		"//evil.example",
		"%2F%2Fevil.example",
		"/\\evil.example",
		"/\t/evil.example",
		"/a\\b",
		"javascript:alert(1)",
		"cat/article",
		"%E0%A4%A",
		["https://evil.example"],
	])("answers the portal home for %j", (from) => {
		expect(toSafeFrom(from, "/docs")).toBe("/docs/");
	});

	test.each(["/..//evil.example", "/a/..//evil.example?x=1"])(
		"does not let %s fold into a protocol-relative url",
		(from) => {
			expect(toSafeFrom(from, "")).toBe("/");
			expect(toSafeFrom(from, "/docs")).toBe("/docs/");
		},
	);

	test("answers / on a portal without a base path", () => {
		expect(toSafeFrom(undefined, "")).toBe("/");
		expect(toSafeFrom("/cat/a", "")).toBe("/cat/a");
	});

	test("takes the first of repeated parameters", () => {
		expect(toSafeFrom(["/docs/a", "https://evil.example"], "/docs")).toBe("/docs/a");
	});
});
