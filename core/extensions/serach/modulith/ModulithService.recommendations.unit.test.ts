import Path from "@core/FileProvider/Path/Path";
import { BuiltCatalogs } from "./BuiltCatalogs";
import { SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const gate = () => {
	let open: () => void;
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open: () => open() };
};

test("indexes recommendations before text indexing finishes and waits for the search worker", async () => {
	const query = "AB-CD-EF-GH-IJ-KL-MN";
	const createArticle = (name: string, searchPhrases: string[]) => ({
		logicPath: `docs/${name}`,
		ref: { path: new Path(`docs/${name}.md`) },
		props: { searchPhrases },
		getTitle: () => name,
	});
	const weak = createArticle("weak", ["abcdefghijkxyz"]);
	const close = createArticle("close", ["abcdefghijkxyz", "abcdefghijklmq"]);
	const exact = createArticle("exact", [query.toLowerCase()]);
	const ordinary = createArticle("ordinary", []);
	const articles = [weak, close, exact, ordinary];
	const catalog = {
		name: "docs",
		props: {},
		behavior: {},
		getItems: () => articles,
		getRootCategory: () => undefined,
		findArticle: (logicPath: string) => articles.find((article) => article.logicPath === logicPath),
		getPathname: (article?: (typeof articles)[number]) => (article ? `/${article.logicPath}` : "/docs"),
	};
	const workspace = {
		path: () => "/ws",
		getContextlessCatalog: async () => catalog,
		getAllCatalogs: () => new Map([["docs", catalog]]),
		getFileProvider: () => ({}),
	};
	const searchBatch = jest.fn(async () => [
		[ordinary, weak, exact].map((article) => ({
			article: {
				metadata: {
					type: "article",
					catalogId: "docs",
					logicPath: article.logicPath,
					refPath: article.ref.path.value,
				},
			},
			title: [{ type: "text", text: article.getTitle() }],
			items: [],
			breadcrumbs: [],
		})),
	]);
	const service = new ModulithService({
		wm: { current: () => workspace },
		localClient: { searchBatch },
		builtCatalogs: new BuiltCatalogs({ exists: async () => false, read: async () => "", write: async () => {} }),
		caches: new SearchCaches(undefined),
	} as never);

	const started = gate();
	const finish = gate();
	const workerCalled = gate();
	const workerReady = gate();
	searchBatch.mockImplementationOnce(async () => {
		workerCalled.open();
		await workerReady.opened;
		return [[]];
	});
	const internals = service as never as Record<string, () => void | Promise<void>>;
	jest.spyOn(internals, "_beginUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_endUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_updateCatalogSearchArticles").mockResolvedValue(undefined);
	jest.spyOn(internals, "_updateSearchArticles").mockImplementation(async () => {
		started.open();
		await finish.opened;
		return { incomplete: false } as never;
	});

	const args = { items: [{ query, articleRefPaths: new Set(articles.map((article) => article.ref.path.value)) }] };
	const ranked = [exact, close, weak].map((article) =>
		expect.objectContaining({ refPath: article.ref.path.value, isRecommended: true }),
	);
	const before = await service.indexVersion();
	const indexing = service.updateIndex({ catalogName: "docs" });
	try {
		await Promise.race([started.opened, indexing]);
		expect(await service.indexVersion()).toBeGreaterThan(before);
		const search = service.searchBatch(args);
		expect(await Promise.race([workerCalled.opened.then(() => "worker"), search])).toBe("worker");
		workerReady.open();
		expect(await search).toEqual([ranked]);
	} finally {
		workerReady.open();
		finish.open();
		await indexing;
	}

	expect(await service.searchBatch(args)).toEqual([
		[...ranked, expect.objectContaining({ refPath: ordinary.ref.path.value, isRecommended: false })],
	]);
	expect(searchBatch).toHaveBeenCalledTimes(2);
});
