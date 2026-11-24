import { tabsBlockKey, useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";

describe("useArticleTabsStore", () => {
	beforeEach(() => {
		localStorage.clear();
		useArticleTabsStore.setState({ active: {} });
	});

	it("builds a key from the article path and the block index", () => {
		expect(tabsBlockKey("a/b", 2)).toBe("a/b#2");
	});

	it("keeps the active tab per key", () => {
		useArticleTabsStore.getState().setActive("a#0", 2);
		useArticleTabsStore.getState().setActive("a#1", 1);

		expect(useArticleTabsStore.getState().active).toEqual({ "a#0": 2, "a#1": 1 });
	});

	it("persists the active tabs under gx-article-tabs", () => {
		useArticleTabsStore.getState().setActive("a#0", 2);

		expect(JSON.parse(localStorage.getItem("gx-article-tabs"))).toEqual({
			state: { active: { "a#0": 2 } },
			version: 1,
		});
	});

	it("restores the active tabs from storage", async () => {
		localStorage.setItem("gx-article-tabs", JSON.stringify({ state: { active: { "a#0": 3 } }, version: 1 }));

		await useArticleTabsStore.persist.rehydrate();

		expect(useArticleTabsStore.getState().active).toEqual({ "a#0": 3 });
	});
});
