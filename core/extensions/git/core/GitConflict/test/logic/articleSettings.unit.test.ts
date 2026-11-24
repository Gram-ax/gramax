import { hasArticleSettingsDispute, isArticleSetting } from "@ext/git/core/GitConflict/logic/articleSettings";

const dispute = (key: string) => ({ incoming: "theirs", key, mine: "mine" });

describe("article settings in dispute", () => {
	test("are the article's frontmatter other than its title, catalog properties included", () => {
		expect(isArticleSetting("description")).toBe(true);
		expect(isArticleSetting("myOwnKey")).toBe(true);
		expect(isArticleSetting("properties.status")).toBe(true);
		expect(isArticleSetting("title")).toBe(false);
	});

	test("take the title into their panel only when one of them is disputed", () => {
		expect(hasArticleSettingsDispute([dispute("title")])).toBe(false);
		expect(hasArticleSettingsDispute([dispute("title"), dispute("properties.status")])).toBe(true);
		expect(hasArticleSettingsDispute([dispute("title"), dispute("description")])).toBe(true);
	});
});
