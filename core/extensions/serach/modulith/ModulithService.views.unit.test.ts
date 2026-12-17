import Path from "@core/FileProvider/Path/Path";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { BuiltCatalogs } from "./BuiltCatalogs";
import { SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const enterprise: CatalogView = {
	id: "enterprise",
	name: "Энтерпрайз",
	properties: [],
	filters: [{ id: "distribution", value: ["cloud"] }],
};
const makeResult = (name: string, hidden: boolean) => ({
	article: {
		id: name,
		metadata: { type: "article", catalogId: "docs", logicPath: `docs/${name}`, refPath: `docs/${name}.md` },
	},
	title: [{ type: "text", text: "Войти в приложение" }],
	breadcrumbs: [],
	items: [
		{
			type: "block",
			title: [{ type: "text", text: "Облако" }],
			metadata: { type: "tab", properties: [{ id: "distribution", value: [hidden ? "cloud" : "enterprise"] }] },
			items: [{ type: "paragraph", items: [{ type: "highlight", text: "f,kfrf" }] }],
		},
	],
});
const makeService = (results = [makeResult("login", true)]) => {
	const articles = results.map(({ article }) => ({
		logicPath: article.metadata.logicPath,
		ref: { path: new Path(article.metadata.refPath) },
		props: {},
		getTitle: () => "Войти в приложение",
	}));
	const catalog = {
		name: "docs",
		props: {},
		behavior: {},
		findArticle: (path: string) => articles.find((a) => a.logicPath === path),
		getPathname: (article?: (typeof articles)[number]) => (article ? `/${article.logicPath}` : "/docs"),
	};
	const searchBatch = jest.fn(async () => [structuredClone(results)]);
	const service = new ModulithService({
		wm: {
			current: () => ({
				path: () => "/ws",
				getContextlessCatalog: async () => catalog,
				getFileProvider: () => ({}),
			}),
		},
		localClient: { searchBatch },
		builtCatalogs: new BuiltCatalogs({ exists: async () => false, read: async () => "", write: async () => {} }),
		caches: new SearchCaches(undefined),
	} as never);
	return { service, searchBatch };
};

test("hides a match confined to Cloud in Enterprise and restores it when the view is cleared", async () => {
	const { service } = makeService();
	const args = { query: "f,kfrf", catalogViews: { docs: enterprise } };
	expect(await service.searchBatch({ items: [args] })).toEqual([[]]);
	expect((await service.searchBatch({ items: [{ query: "f,kfrf" }] }))[0]).toHaveLength(1);
});

test("hidden matches do not use up the fifty visible article results", async () => {
	const results = Array.from({ length: 50 }, (_, i) => makeResult(`hidden-${i}`, true));
	results.push(makeResult("visible", false));
	const { service } = makeService(results);
	const [found] = await service.searchBatch({ items: [{ query: "f,kfrf", catalogViews: { docs: enterprise } }] });
	expect(found.map((item) => item.type === "article" && item.refPath)).toEqual(["docs/visible.md"]);
});
