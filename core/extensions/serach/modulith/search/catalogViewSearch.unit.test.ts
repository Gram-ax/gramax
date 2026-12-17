import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { createSearchTokenizer } from "@ext/serach/modulith/createSearchTokenizer";
import SearchArticleContentParser from "@ext/serach/modulith/parsing/SearchArticleContentParser";
import type { SearchArticleItemMetadata } from "@ext/serach/modulith/SearchArticle";
import { ArticleIndex } from "@ics/article-search/data/index";
import { MemoryFsProvider } from "@ics/article-search/fs";
import { DefaultSearcher } from "@ics/article-search/search";
import { filterSearchResultByView } from "./filterSearchResultByView";
import type { SearchResult } from "./ModulithSearchClient";

const enterprise: CatalogView = {
	id: "enterprise",
	name: "Энтерпрайз",
	properties: [],
	filters: [{ id: "distribution", value: ["cloud"] }],
};

test("a persisted search index respects the view of a tab without rebuilding it", async () => {
	const parser = new SearchArticleContentParser({
		articleId: "login",
		title: "Войти в приложение",
		lang: "none",
		getFragmentItems: async () => undefined,
		getPropertyValue: () => undefined,
		getLinkId: () => undefined,
		items: [
			{
				type: "tabs",
				content: [
					{
						type: "tab",
						attrs: { name: "Облако", property: [{ id: "distribution", value: ["cloud"] }] },
						content: [{ type: "paragraph", content: [{ type: "text", text: "f,kfrf" }] }],
					},
					{
						type: "tab",
						attrs: { name: "Энтерпрайз", property: [{ id: "distribution", value: ["enterprise"] }] },
						content: [{ type: "paragraph", content: [{ type: "text", text: "Enterprise instructions" }] }],
					},
				],
			},
		],
	});
	const fs = new MemoryFsProvider();
	const tokenizer = createSearchTokenizer();
	const index = await ArticleIndex.open(fs, "index", tokenizer);
	index.putArticle({ id: "login", items: await parser.parse() });
	await index.commit();
	const reopened = await ArticleIndex.open(fs, "index", tokenizer);
	const searcher = new DefaultSearcher({ reader: reopened, tokenizer });
	const [found] = await searcher.search<SearchArticleItemMetadata>({
		tenant: "test",
		getBreadcrumbArticleIds: async (ids) => ids.map(() => []),
		items: [{ query: "f,kfrf", prefixLastWord: true }],
	});
	expect(found).toHaveLength(1);
	const result: SearchResult = {
		...found[0],
		breadcrumbs: [],
		article: {
			id: "login",
			title: "Войти в приложение",
			metadata: {
				type: "article",
				wsPath: "/ws",
				catalogId: "docs",
				lang: "none",
				refPath: "docs/login.md",
				logicPath: "docs/login",
				properties: {},
			},
		},
	};
	expect(filterSearchResultByView(result, enterprise)).toBeUndefined();
	const cloud = { ...enterprise, id: "cloud", filters: [{ id: "distribution", value: ["enterprise"] }] };
	expect(filterSearchResultByView(result, cloud)?.items).toHaveLength(1);
	expect(filterSearchResultByView(result, undefined)).toBe(result);
});
