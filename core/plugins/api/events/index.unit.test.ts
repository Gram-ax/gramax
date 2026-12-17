import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { PluginStore } from "@plugins/store/PluginStore";
import type { GramaxData } from "../../../../apps/web/src/Gramax";
import { buildAppOpenPayload, buildArticleOpenPayload, PLUGINS_READY_TIMEOUT_MS, waitForPluginsReady } from ".";

describe("waitForPluginsReady", () => {
	const initialState = PluginStore.getState();

	afterEach(() => {
		jest.useRealTimers();
		PluginStore.setState(initialState, true);
	});

	test("waits for an in-progress plugin load", async () => {
		PluginStore.setState({ pluginsReady: false, isLoading: true });
		const ready = waitForPluginsReady();
		let settled = false;
		void ready.then(
			() => {
				settled = true;
			},
			() => {
				settled = true;
			},
		);

		await Promise.resolve();
		expect(settled).toBe(false);

		PluginStore.setState({ pluginsReady: true, isLoading: false });
		await expect(ready).resolves.toBeUndefined();
	});

	test("waits before plugin loading starts", async () => {
		PluginStore.setState({ pluginsReady: false, isLoading: false });
		const ready = waitForPluginsReady();

		PluginStore.setState({ isLoading: true });
		PluginStore.setState({ pluginsReady: true, isLoading: false });

		await expect(ready).resolves.toBeUndefined();
	});

	test("rejects when loading finishes without ready plugins", async () => {
		PluginStore.setState({ pluginsReady: false, isLoading: true });
		const ready = waitForPluginsReady();

		PluginStore.setState({ pluginsReady: false, isLoading: false });
		await expect(ready).rejects.toThrow("Plugins failed to load");
	});

	test("rejects when plugin loading never finishes", async () => {
		jest.useFakeTimers();
		PluginStore.setState({ pluginsReady: false, isLoading: true });
		const ready = waitForPluginsReady();
		const result = expect(ready).rejects.toThrow("Plugins load timeout");

		await jest.advanceTimersByTimeAsync(PLUGINS_READY_TIMEOUT_MS);

		await result;
	});
});

describe("buildArticleOpenPayload", () => {
	const link = (title: string, isCurrentLink = false, items?: ItemLink[]) =>
		({ title, isCurrentLink, ...(items && { items }) }) as unknown as ItemLink;

	const parentArticleOf = (itemLinks: ItemLink[]) =>
		buildArticleOpenPayload({
			catalogProps: { title: "Catalog" },
			articleProps: { title: "Article" },
			itemLinks,
		} as unknown as ArticlePageData).context.parentArticle;

	test("takes the title of the section the article lies in", () => {
		const itemLinks = [link("First"), link("Section", false, [link("Other"), link("Article", true)])];
		expect(parentArticleOf(itemLinks)).toBe("Section");
	});

	test("takes the nearest section in nested sections", () => {
		const itemLinks = [link("Outer", false, [link("Inner", false, [link("Article", true)])])];
		expect(parentArticleOf(itemLinks)).toBe("Inner");
	});

	test("takes the enclosing section for a section's own article", () => {
		const itemLinks = [link("Outer", false, [link("Inner", true, [link("Child")])])];
		expect(parentArticleOf(itemLinks)).toBe("Outer");
	});

	test("is empty for an article in the catalog root", () => {
		expect(parentArticleOf([link("Section", false, [link("Child")]), link("Article", true)])).toBe("");
	});

	test("gives the catalog name and the path of the article inside the catalog", () => {
		const { context } = buildArticleOpenPayload({
			catalogProps: { title: "Вклады", name: "vklady" },
			articleProps: { title: "Доходный", logicPath: "vklady/deposits/dokhodnyy" },
			itemLinks: [],
		} as unknown as ArticlePageData);

		expect(context).toMatchObject({ catalogName: "Вклады", catalog: "vklady", articlePath: "deposits/dokhodnyy" });
	});

	test("has no article path for the catalog root", () => {
		const { context } = buildArticleOpenPayload({
			catalogProps: { title: "Вклады", name: "vklady" },
			articleProps: { title: "Вклады", logicPath: "vklady" },
			itemLinks: [],
		} as unknown as ArticlePageData);

		expect(context.articlePath).toBeUndefined();
	});
});

describe("buildAppOpenPayload", () => {
	const link = (title: string, isCurrentLink = false, items?: ItemLink[]) =>
		({ title, isCurrentLink, ...(items && { items }) }) as unknown as ItemLink;

	test("gives the section of the opened article", () => {
		const data = { itemLinks: [link("Section", false, [link("Article", true)])] };
		expect(buildAppOpenPayload({ data, context: {}, path: "/a" } as unknown as GramaxData).parentArticle).toBe(
			"Section",
		);
	});

	test("gives the catalog name and the path of the opened article", () => {
		const data = { catalogProps: { name: "vklady" }, articleProps: { logicPath: "vklady/deposits/dokhodnyy" } };
		expect(buildAppOpenPayload({ data, context: {}, path: "/a" } as unknown as GramaxData)).toMatchObject({
			catalog: "vklady",
			articlePath: "deposits/dokhodnyy",
		});
	});

	test("has no parent article off an article page", () => {
		expect(
			buildAppOpenPayload({ data: {}, context: {}, path: "/" } as unknown as GramaxData).parentArticle,
		).toBeUndefined();
	});
});
