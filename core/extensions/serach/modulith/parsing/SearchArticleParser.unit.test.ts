import DiagramType from "@core/components/Diagram/DiagramType";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { XxHash } from "@core/Hash/Hasher";
import { RESOURCE_PARSE_PARALLEL_LIMIT } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import { MultiLock } from "@ics/article-search-utils";
import { getResourceArticleId } from "./getArticleId";
import { SearchArticleParser } from "./SearchArticleParser";

// Freeing needs ArrayBuffer.prototype.transfer (Node 21+); without it the buffer is left to the collector.
const itFreesBuffers = "transfer" in ArrayBuffer.prototype ? it : it.skip;

describe("SearchArticleParser", () => {
	beforeAll(async () => await XxHash.init());

	it("does not read diagram resources when resource search is disabled", async () => {
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(),
		};
		const parsedContent = {
			editTree: {
				content: [
					{
						type: "diagrams",
						attrs: { diagramName: DiagramType.mermaid, src: "./chart.mermaid" },
					},
					{
						type: "blockMd",
						attrs: {
							tag: [{ name: "Db-diagram", attributes: { src: "./diagrams/Sales.yaml" } }],
						},
					},
				],
			},
			parsedContext: { getResourceManager: () => resourceManager },
		} as unknown as Content;
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
			parsedContent: { read: async () => parsedContent },
			isParseStale: () => false,
		} as unknown as Article;
		const fileProvider = { getItemRef: jest.fn() };
		const catalog = {
			name: "catalog",
			props: { language: "none" },
			customProviders: { fragmentProvider: { getArticle: () => undefined } },
		} as unknown as ReadonlyCatalog;
		const parser = new SearchArticleParser({
			resourceParseClient: undefined,
			tablesManager: {} as never,
		} as never);

		await parser.getSearchArticles("workspace", fileProvider as never, catalog, [article], false, false);

		expect(resourceManager.getContent).not.toHaveBeenCalled();
		expect(fileProvider.getItemRef).not.toHaveBeenCalled();
	});

	it("delegates resource file reading to the resource parse worker", async () => {
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/report.docx")),
		};
		const resourceParseClient = {
			parseResource: jest.fn(),
			parseResourceFile: jest.fn().mockResolvedValue({ hash: "new-hash", items: [] }),
		};
		const parser = new SearchArticleParser({
			resourceParseClient,
			tablesManager: {} as never,
		} as never);
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
		} as unknown as Article;
		const catalog = {
			name: "catalog",
			props: { language: "none" },
		} as unknown as ReadonlyCatalog;

		await parser.parseResourceArticles(
			[new Path("report.docx")],
			resourceManager as never,
			{ kind: "disk" } as never,
			"workspace",
			article,
			catalog,
			{},
			[],
			new MultiLock(),
		);

		expect(resourceManager.getContent).not.toHaveBeenCalled();
		expect(resourceParseClient.parseResourceFile).toHaveBeenCalledWith(
			expect.objectContaining({
				source: { targets: [{ kind: "disk", path: "/workspace/article/report.docx" }] },
				format: "docx",
				title: "report.docx",
			}),
			expect.any(Function),
		);
	});

	it("does not fall back to main-thread reading when worker cannot find a resource file", async () => {
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/missing.docx")),
		};
		const resourceParseClient = {
			parseResource: jest.fn(),
			parseResourceFile: jest.fn().mockResolvedValue(null),
		};
		const parser = new SearchArticleParser({
			resourceParseClient,
			tablesManager: {} as never,
		} as never);
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
		} as unknown as Article;
		const catalog = {
			name: "catalog",
			props: { language: "none" },
		} as unknown as ReadonlyCatalog;

		await parser.parseResourceArticles(
			[new Path("missing.docx")],
			resourceManager as never,
			{ kind: "disk" } as never,
			"workspace",
			article,
			catalog,
			{},
			[],
			new MultiLock(),
		);

		expect(resourceManager.getContent).not.toHaveBeenCalled();
	});

	const parseUnchangedResource = async (data: Buffer) => {
		const resource = new Path("report.docx");
		const resourceManager = {
			getContent: jest.fn().mockResolvedValue(data),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/report.docx")),
		};
		const resourceParseClient = {
			parseResource: jest.fn(),
		};
		const parser = new SearchArticleParser({
			resourceParseClient,
			tablesManager: {} as never,
		} as never);
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
		} as unknown as Article;
		const catalog = {
			name: "catalog",
			props: { language: "none" },
		} as unknown as ReadonlyCatalog;
		const id = getResourceArticleId("workspace", article.logicPath, resource.nameWithExtension);

		const result = await parser.parseResourceArticles(
			[resource],
			resourceManager as never,
			{ kind: "disk" } as never,
			"workspace",
			article,
			catalog,
			{},
			[{ id, metadata: { hash: String(XxHash.single(data)) } }] as never,
			new MultiLock(),
		);
		return { id, result, resourceParseClient };
	};

	it("does not parse an unchanged resource in the main process", async () => {
		const data = Buffer.from("unchanged resource");

		const { id, result, resourceParseClient } = await parseUnchangedResource(data);

		expect(resourceParseClient.parseResource).not.toHaveBeenCalled();
		expect(result.unchangedResources).toEqual([id]);
		// A short file shares its buffer with others, which stay intact
		expect(data.toString()).toBe("unchanged resource");
	});

	itFreesBuffers("frees an unchanged resource as soon as it is hashed", async () => {
		const data = Buffer.from(new ArrayBuffer(64));
		data.write("unchanged resource");

		await parseUnchangedResource(data);

		expect(data.byteLength).toBe(0);
	});

	const createResourceParsing = () => {
		const pendingParses: (() => void)[] = [];
		const resourceManager = {
			getContent: jest.fn(async (path: Path) => Buffer.from(path.value)),
			getAbsolutePath: jest.fn(),
		};
		const resourceParseClient = {
			parseResource: jest.fn(() => new Promise((resolve) => pendingParses.push(() => resolve([])))),
		};
		const parser = new SearchArticleParser({
			resourceParseClient,
			tablesManager: {} as never,
		} as never);
		const catalog = {
			name: "catalog",
			props: { language: "none" },
		} as unknown as ReadonlyCatalog;
		const parseArticleResources = (name: string) =>
			parser.parseResourceArticles(
				Array.from({ length: 5 }, (_, i) => new Path(`${name}-${i}.pdf`)),
				resourceManager as never,
				{ kind: "disk" } as never,
				"workspace",
				{
					logicPath: `${name}.md`,
					ref: { path: { value: `${name}.md` } },
					props: { properties: [] },
					getTitle: () => name,
				} as unknown as Article,
				catalog,
				{},
				[],
				new MultiLock(),
			);
		const finishParses = async (parsing: Promise<unknown>) => {
			let done = false;
			void parsing.then(() => (done = true));
			while (!done) {
				pendingParses.splice(0).forEach((resolve) => resolve());
				await settle();
			}
		};
		return { parser, resourceManager, parseArticleResources, finishParses };
	};
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

	it("reads no more resources on the main thread than the parse workers take at once", async () => {
		const { resourceManager, parseArticleResources, finishParses } = createResourceParsing();

		const parsing = Promise.all([parseArticleResources("first"), parseArticleResources("second")]);
		await settle();

		expect(resourceManager.getContent).toHaveBeenCalledTimes(RESOURCE_PARSE_PARALLEL_LIMIT);

		await finishParses(parsing);
		const results = await parsing;

		expect(resourceManager.getContent).toHaveBeenCalledTimes(10);
		expect(results.flatMap((x) => x.searchArticles)).toHaveLength(10);
	});

	it("starts no resource while the index is being saved", async () => {
		const { parser, resourceManager, parseArticleResources, finishParses } = createResourceParsing();
		let finishSave = () => {};

		const saving = parser.withResourceParsingPaused(() => new Promise<void>((resolve) => (finishSave = resolve)));
		const parsing = parseArticleResources("article");
		await settle();

		expect(resourceManager.getContent).not.toHaveBeenCalled();

		finishSave();
		await saving;
		await finishParses(parsing);

		expect(resourceManager.getContent).toHaveBeenCalledTimes(5);
	});

	it("saves the index once the resources being parsed are done", async () => {
		const { parser, parseArticleResources, finishParses } = createResourceParsing();
		const save = jest.fn(async () => {});

		const parsing = parseArticleResources("article");
		await settle();
		const saving = parser.withResourceParsingPaused(save);
		await settle();

		expect(save).not.toHaveBeenCalled();

		await finishParses(parsing);
		await saving;

		expect(save).toHaveBeenCalledTimes(1);
	});
});
