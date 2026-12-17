import {
	hasArticleSettingsDispute,
	hasCatalogPropertyDispute,
	isArticleSetting,
	isCatalogProperty,
} from "@ext/git/core/GitConflict/logic/articleSettings";

const dispute = (key: string) => ({ incoming: "theirs", key, mine: "mine" });

describe("article settings in dispute", () => {
	test("are the article's frontmatter other than its title and catalog properties", () => {
		expect(isArticleSetting("description")).toBe(true);
		expect(isArticleSetting("myOwnKey")).toBe(true);
		expect(isArticleSetting("properties.status")).toBe(false);
		expect(isArticleSetting("title")).toBe(false);
	});

	test("identify catalog properties separately from article settings", () => {
		expect(isCatalogProperty("properties.status")).toBe(true);
		expect(isCatalogProperty("description")).toBe(false);
		expect(isCatalogProperty("title")).toBe(false);
		expect(hasCatalogPropertyDispute([dispute("title"), dispute("description")])).toBe(false);
		expect(hasCatalogPropertyDispute([dispute("title"), dispute("properties.status")])).toBe(true);
	});

	test("take the title into their panel only when one of them is disputed", () => {
		expect(hasArticleSettingsDispute([dispute("title")])).toBe(false);
		expect(hasArticleSettingsDispute([dispute("title"), dispute("properties.status")])).toBe(false);
		expect(hasArticleSettingsDispute([dispute("title"), dispute("description")])).toBe(true);
	});
});
