import { AgentArticleParser } from "../parser";
import type { ToolExecutionContext } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { SearchResults } from "../utils/searchResults";
import { runSearchCatalogs } from "./searchCatalogs";

jest.mock("@ext/serach/utils/getDescendantArticleIds", () => ({
	getDescendantArticleIds: async () => ["docs/guides/_index.md", "docs/guides/setup.md"],
}));

const item = (path: string) => ({ ref: { path: { value: path } } });
const items = [item("docs/intro.md"), item("docs/guides/_index.md"), item("docs/guides/setup.md")];
const files: Record<string, string> = {
	"docs/intro.md": "token\ntoken\ntoken\ntoken",
	"docs/guides/_index.md": "token",
	"docs/guides/setup.md": "token",
};

const catalog = { getContentItems: () => items };
const app = {
	wm: {
		current: () => ({
			getFileProvider: () => ({ read: async (path: { value: string }) => files[path.value] }),
			getContextlessCatalog: async () => catalog,
		}),
	},
};

const article = (refPath: string) => ({ type: "article", refPath });
const searchCommand = jest.fn();
const commands = {
	search: {
		resetSearchData: { do: async () => {} },
		getIndexingProgress: {
			do: async () => ({
				iterator: (async function* () {
					yield '{"type":"done"}\n';
				})(),
			}),
		},
		searchCommand: { do: searchCommand },
	},
};

const search = (input: Record<string, unknown>) =>
	runSearchCatalogs({ app, ctx: {}, commands, input } as unknown as ToolExecutionContext);

const hitPaths = (result: Awaited<ReturnType<typeof search>>) =>
	(result.data as { hits: { itemPath: string }[] }).hits.map((hit) => hit.itemPath);

describe("search_catalogs scope", () => {
	beforeEach(() => {
		jest.spyOn(CatalogItemLookup, "getReadableCatalog").mockResolvedValue(catalog as never);
		jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
		jest.spyOn(CatalogItemLookup, "resolveReadable").mockImplementation(
			async (_ctx, _catalog, _name, itemPath) => ({
				item: item(itemPath === "guides/" ? "docs/guides/_index.md" : `docs/${itemPath}.md`) as never,
				lookup: new CatalogItemLookup("docs", itemPath),
			}),
		);
		jest.spyOn(CatalogItemLookup, "fromCatalogItem").mockImplementation(
			(_catalog, found) => new CatalogItemLookup("docs", found.ref.path.value.replace("docs/", "")),
		);
		jest.spyOn(AgentArticleParser, "open").mockRejectedValue(new Error("no parser"));
	});

	afterEach(() => jest.restoreAllMocks());

	test("returns every match of one article up to maxMatches", async () => {
		const result = await search({
			query: "token",
			catalogName: "docs",
			itemPath: "intro",
			regex: true,
			maxMatches: 10,
		});

		expect(hitPaths(result)).toEqual(["intro"]);
		expect((result.data as { hits: { matches: unknown[] }[] }).hits[0].matches).toHaveLength(4);
	});

	test("keeps two matches per document by default", async () => {
		const result = await search({ query: "token", catalogName: "docs", itemPath: "intro", regex: true });

		expect((result.data as { hits: { matches: unknown[] }[] }).hits[0].matches).toHaveLength(2);
	});

	test("flags a document with more matches than maxMatches", async () => {
		const result = await search({
			query: "token",
			catalogName: "docs",
			itemPath: "intro",
			regex: true,
			maxMatches: 3,
		});

		const [hit] = (result.data as { hits: { matches: unknown[]; moreMatches?: true }[] }).hits;
		expect(hit.matches).toHaveLength(3);
		expect(hit.moreMatches).toBe(true);
	});

	test("does not flag a document whose matches all fit", async () => {
		const result = await search({
			query: "token",
			catalogName: "docs",
			itemPath: "intro",
			regex: true,
			maxMatches: 4,
		});

		expect((result.data as { hits: { moreMatches?: true }[] }).hits[0]).not.toHaveProperty("moreMatches");
	});

	test("searches only the section's own text without recursive", async () => {
		const result = await search({ query: "token", catalogName: "docs", itemPath: "guides/", regex: true });

		expect(hitPaths(result)).toEqual(["guides/"]);
	});

	test("includes nested articles with recursive", async () => {
		const result = await search({
			query: "token",
			catalogName: "docs",
			itemPath: "guides/",
			recursive: true,
			regex: true,
		});

		expect(hitPaths(result)).toEqual(["guides/", "guides/setup"]);
	});

	test("rejects maxMatches below one", async () => {
		const result = await search({
			query: "token",
			catalogName: "docs",
			itemPath: "intro",
			regex: true,
			maxMatches: 0,
		});

		expect(result.ok).toBe(false);
	});

	test("requires itemPath with maxMatches", async () => {
		const result = await search({ query: "token", catalogName: "docs", regex: true, maxMatches: 10 });

		expect(result.ok).toBe(false);
	});

	describe("index search", () => {
		const sectionResults = [
			article("docs/guides/_index.md"),
			article("docs/guides/setup.md"),
			{ type: "catalog", name: "docs" },
		];

		const compactedRaw = async (input: Record<string, unknown>) => {
			searchCommand.mockResolvedValue(sectionResults);
			const compact = jest.spyOn(SearchResults, "compact").mockResolvedValue({ hits: [], hasMore: false });
			await search({ query: "token", catalogName: "docs", itemPath: "guides/", ...input });
			return compact.mock.calls[0][0].raw;
		};

		test("narrows the index search to the section", async () => {
			await compactedRaw({});

			expect(searchCommand).toHaveBeenCalledWith(
				expect.objectContaining({ articleRefFilter: "docs/guides/_index.md" }),
			);
		});

		test("keeps only the section's own text without recursive", async () => {
			expect(await compactedRaw({})).toEqual([article("docs/guides/_index.md")]);
		});

		test("keeps nested articles with recursive", async () => {
			expect(await compactedRaw({ recursive: true })).toEqual(sectionResults);
		});
	});

	test("requires catalogName with itemPath", async () => {
		const result = await search({ query: "token", itemPath: "intro" });

		expect(result.ok).toBe(false);
	});
});
