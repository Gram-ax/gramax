import { initBackendModules } from "@app/resolveModule/backend";
import { DependencyCheck } from "@core/ContentCache/ContentCache";
import { articleDependency, type Dependencies, DependencySet } from "@core/ContentCache/Dependency";
import DiagramType from "@core/components/Diagram/DiagramType";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { XxHash } from "@core/Hash/Hasher";
import UiLanguage from "@ext/localization/core/model/Language";
import { RESOURCE_PARSE_PARALLEL_LIMIT } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import { ArticleItemCollector } from "@ics/article-search/article";
import { MultiLock } from "@ics/article-search-utils";
import { type CachedSearchArticle, SearchCaches } from "../cache/SearchCaches";
import { ResourceParseError } from "../resourceParse/ResourceParseClient";
import * as extractTextsMermaidModule from "./extractTextsMermaid";
import { getResourceArticleId } from "./getArticleId";
import { PdfIndexPass } from "./PdfIndexPass";
import { SearchArticleParser } from "./SearchArticleParser";

const recordingContext = () => {
	const recorded = new DependencySet();
	return {
		dependOn: recorded.dependOn.bind(recorded),
		markIncomplete: recorded.markIncomplete.bind(recorded),
		dependencies: () => recorded.snapshot(),
	};
};

type ArticleSetup = {
	items?: unknown[];
	/** What reading a diagram file gives; `ResourceManager` answers a failed read with `null`, as a missing file. */
	readFile?: Buffer | null;
	fileExists?: boolean;
	parse?: () => Promise<never>;
	fragment?: Article;
};

const parseArticleWith = ({ items = [], readFile = null, fileExists = false, parse, fragment }: ArticleSetup) => {
	const resourceManager = {
		getContent: async () => readFile,
		exists: async () => fileExists,
		getAbsolutePath: (path: Path) => path,
		getReadableAbsolutePath: async (path: Path) => path,
	};
	const parsedContent = {
		editTree: { content: items },
		parsedContext: { getResourceManager: () => resourceManager },
	};
	const parser = new SearchArticleParser({
		parser: { parse: parse ?? (async () => parsedContent) },
		parserContextFactory: {
			fromArticle: async () => recordingContext(),
			getDiagramRendererServerUrl: async () => "http://127.0.0.1:9",
		},
		resourceParseClient: undefined,
		tablesManager: {} as never,
	} as never);
	const article = {
		logicPath: "article.md",
		ref: { path: new Path("article.md") },
		props: { properties: [] },
		getTitle: () => "Article",
		getContent: async () => "text",
	} as unknown as Article;
	const catalog = {
		name: "catalog",
		props: { language: "none" },
		articleScopes: { names: () => [] },
		customProviders: { fragmentProvider: { getArticle: (id: string) => (id === "f" ? fragment : undefined) } },
	} as unknown as ReadonlyCatalog;
	return parser.createSearchArticle("workspace", {} as never, catalog, article, true);
};

const diagram = (diagramName: string, attrs: Record<string, string>) => ({
	type: "diagrams",
	attrs: { diagramName, ...attrs },
});
// Freeing needs ArrayBuffer.prototype.transfer (Node 21+); without it the buffer is left to the collector.
const itFreesBuffers = "transfer" in ArrayBuffer.prototype ? it : it.skip;

describe("SearchArticleParser", () => {
	beforeAll(async () => {
		await Promise.all([XxHash.init(), initBackendModules()]);
	});

	it("shares a linked Draw.io file within one pass and records it for each article", async () => {
		const path = new Path("catalog/shared.svg");
		const read = jest.fn(() =>
			Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>Shared text</text></svg>'),
		);
		const resourceManager = {
			getContent: read,
			getReadableAbsolutePath: async () => path,
		};
		const parser = new SearchArticleParser({
			parser: {
				parse: async () => ({
					editTree: { content: [{ type: "drawio", attrs: { src: "./shared.svg" } }] },
					parsedContext: { getResourceManager: () => resourceManager },
				}),
			},
			parserContextFactory: { fromArticle: async () => recordingContext() },
			resourceParseClient: {},
		} as never);
		const articles = ["first.md", "second.md"].map(
			(logicPath) =>
				({
					logicPath,
					ref: { path: new Path(logicPath) },
					props: { properties: [] },
					getTitle: () => logicPath,
					getContent: async () => "article text",
				}) as unknown as Article,
		);
		const catalog = { name: "catalog", props: { language: "none" } } as unknown as ReadonlyCatalog;
		const entries = await new SearchCaches(undefined).cacheOf("workspace", catalog.name, "recipe");
		const run = () =>
			parser.getSearchArticles("workspace", {} as never, catalog, articles, true, false, undefined, {
				entries,
				check: new DependencyCheck(async () => undefined),
				language: UiLanguage.ru,
				verifies: () => false,
				fromScratch: true,
				stale: [],
			});

		const { searchArticles } = await run();
		expect(read).toHaveBeenCalledTimes(1);
		for (const article of searchArticles) {
			expect(article.items.entries.map((entry) => entry.text)).toContain("Shared text");
			expect(entries.dependenciesOf(article.id)).toContainEqual(
				expect.objectContaining({ kind: "file", key: path.value }),
			);
		}
		await run();
		expect(read).toHaveBeenCalledTimes(2);
	});

	it("indexes a Draw.io diagram whose pending read was evicted from the cache", async () => {
		let startRead: () => void;
		let finishRead: () => void;
		const readStarted = new Promise<void>((resolve) => {
			startRead = resolve;
		});
		const readFinished = new Promise<void>((resolve) => {
			finishRead = resolve;
		});
		const resourceManager = {
			getReadableAbsolutePath: async (path: Path) => path,
			getContent: async (path: Path) => {
				if (path.value === "slow.svg") {
					startRead();
					await readFinished;
				} else {
					await readStarted;
					if (path.value === "finish.svg") finishRead();
				}
				return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><text>${path.value}</text></svg>`);
			},
		};
		const parser = new SearchArticleParser({
			parser: {
				parse: async (text: string) => {
					const sources =
						text === "slow.md"
							? ["slow.svg"]
							: [...Array.from({ length: 128 }, (_, i) => `${i}.svg`), "finish.svg"];
					return {
						editTree: { content: sources.map((src) => ({ type: "drawio", attrs: { src } })) },
						parsedContext: { getResourceManager: () => resourceManager },
					};
				},
			},
			parserContextFactory: { fromArticle: async () => recordingContext() },
			resourceParseClient: {},
		} as never);
		const articles = ["slow.md", "other.md"].map(
			(logicPath) =>
				({
					logicPath,
					ref: { path: new Path(logicPath) },
					props: { properties: [] },
					getTitle: () => logicPath,
					getContent: async () => logicPath,
				}) as unknown as Article,
		);
		const catalog = { name: "catalog", props: { language: "none" } } as unknown as ReadonlyCatalog;

		const { searchArticles } = await parser.getSearchArticles("workspace", {} as never, catalog, articles, true);

		expect(searchArticles[0].items.entries.map((entry) => entry.text)).toContain("slow.svg");
	});

	it.each([false, true])("shares a PDF between articles (warm index: %s)", async (warm) => {
		const path = new Path("catalog/shared.pdf");
		const data = Buffer.from("PDF contents");
		const hash = String(XxHash.single(data));
		const rm = {
			getContent: jest.fn(async () => Buffer.from(data)),
			getReadableAbsolutePath: async () => path,
		};
		const createItems = (id: string, title: string) => {
			const collector = new ArticleItemCollector(id, title);
			collector.enterHeading("Heading", 1);
			collector.addText(Array.from({ length: 78 }, (_, index) => `word${index}`).join(" "));
			collector.enterHeading("Nested", 2);
			collector.addText("Nested text");
			collector.enterHeading("Sibling", 1);
			return collector.finish();
		};
		const parseResource = jest.fn(async (id: string, title: string) => createItems(id, title));
		const parser = new SearchArticleParser({ resourceParseClient: { parseResource } } as never);
		const catalog = { name: "catalog", props: { language: "none" } } as unknown as ReadonlyCatalog;
		const locks = new MultiLock();
		const pdfs = new PdfIndexPass();
		const process = (logicPath: string) => {
			const article = { logicPath, ref: { path: new Path(logicPath) } } as Article;
			const file = new Path("shared.pdf");
			const id = getResourceArticleId("workspace", logicPath, file.nameWithExtension);
			return parser.parseResourceArticles(
				[file],
				rm as never,
				{} as never,
				"workspace",
				article,
				catalog,
				{},
				warm ? ([{ id, metadata: { hash } }] as never) : [],
				locks,
				undefined,
				pdfs,
			);
		};

		const articles = ["first.md", "second.md"];
		const results = await Promise.all(articles.map(process));

		expect(rm.getContent).toHaveBeenCalledTimes(1);
		expect(parseResource).toHaveBeenCalledTimes(warm ? 0 : 1);
		for (const [index, result] of results.entries()) {
			const id = getResourceArticleId("workspace", articles[index], "shared.pdf");
			if (warm) expect(result.unchangedResources).toEqual([id]);
			else expect(result.searchArticles[0].items).toEqual(createItems(id, "shared.pdf"));
		}
	});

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
			ref: { path: new Path("article.md") },
			props: { properties: [] },
			getTitle: () => "Article",
			getContent: async () => "text",
		} as unknown as Article;
		const fileProvider = { getItemRef: jest.fn() };
		const catalog = {
			name: "catalog",
			props: { language: "none" },
			customProviders: { fragmentProvider: { getArticle: () => undefined } },
		} as unknown as ReadonlyCatalog;
		const parser = new SearchArticleParser({
			parser: { parse: async () => parsedContent },
			parserContextFactory: { fromArticle: async () => recordingContext() },
			resourceParseClient: undefined,
			tablesManager: {} as never,
		} as never);

		await parser.getSearchArticles("workspace", fileProvider as never, catalog, [article], false, false);

		expect(resourceManager.getContent).not.toHaveBeenCalled();
		expect(fileProvider.getItemRef).not.toHaveBeenCalled();
	});

	describe("completeness", () => {
		const flow = diagram(DiagramType.mermaid, { src: "./flow.mermaid" });

		beforeEach(() => {
			jest.spyOn(extractTextsMermaidModule, "extractTextsMermaid").mockResolvedValue(["A", "B"]);
		});

		afterEach(() => {
			jest.restoreAllMocks();
		});

		it("is complete when every diagram was read and parsed", async () => {
			const { dependencies } = await parseArticleWith({
				items: [flow],
				readFile: Buffer.from("graph TD\n  A --> B"),
				fileExists: true,
			});

			expect(dependencies.complete).toBe(true);
		});

		it("is incomplete when the PlantUML server gave no answer", async () => {
			const server = jest.fn(async () => ({ ok: false, status: 502, text: async () => "Bad gateway" }));
			Reflect.set(globalThis, "fetch", server);
			try {
				const { dependencies } = await parseArticleWith({
					items: [diagram(DiagramType["plant-uml"], { content: "@startuml\nA -> B\n@enduml" })],
				});

				expect(dependencies.complete).toBe(false);
				expect(server).toHaveBeenCalled();
			} finally {
				Reflect.deleteProperty(globalThis, "fetch");
			}
		});

		it("is incomplete when a diagram file that is there failed to read", async () => {
			const { dependencies } = await parseArticleWith({ items: [flow], readFile: null, fileExists: true });

			expect(dependencies.complete).toBe(false);
		});

		it("records a missing diagram file as found empty, not as a failure", async () => {
			const { dependencies } = await parseArticleWith({ items: [flow], readFile: null, fileExists: false });

			expect(dependencies.complete).toBe(true);
			expect(dependencies.list).toContainEqual({ kind: "file", key: "./flow.mermaid", fingerprint: null });
		});

		it("is incomplete when the article itself failed to parse", async () => {
			const { dependencies } = await parseArticleWith({
				parse: async () => {
					throw new Error("parser crashed");
				},
			});

			expect(dependencies.complete).toBe(false);
		});

		describe("a fragment parse in memory", () => {
			const ownText = { kind: "article" as const, key: "f.md", fingerprint: "f" };
			const tableFile = { kind: "file" as const, key: "tables.yaml", fingerprint: "t" };
			const fragmentWith = (list: Dependencies["list"]) =>
				({
					ref: { path: new Path("f.md") },
					parsedContent: {
						read: async () => ({ editTree: { content: [] }, dependencies: { list, complete: true } }),
					},
				}) as unknown as Article;
			const parseWith = (fragment: Article) =>
				parseArticleWith({ items: [{ type: "fragment", attrs: { id: "f" } }], fragment });

			it("brings what it read into the article", async () => {
				const { dependencies } = await parseWith(fragmentWith([ownText, tableFile]));

				expect(dependencies.complete).toBe(true);
				expect(dependencies.list).toEqual(expect.arrayContaining([ownText, tableFile]));
			});

			it("makes the article incomplete when it can't vouch for its text", async () => {
				expect((await parseWith(fragmentWith([tableFile]))).dependencies.complete).toBe(false);
			});
		});
	});

	describe("an article whose sources did not change", () => {
		const cached: CachedSearchArticle = {
			title: "Cached title",
			items: { rootId: "root", ids: ["root", "text"], entries: [] },
			remoteItems: [{ type: "text", text: "cached text" }] as CachedSearchArticle["remoteItems"],
			resources: [],
		};
		const article = {
			logicPath: "docs/article",
			ref: { path: new Path("docs/article.md") },
			props: { properties: [{ id: "Status", value: ["done"] }] },
			getTitle: () => "Article",
			getContent: async () => "text",
		} as unknown as Article;
		const catalog = { name: "docs", props: { language: "none" } } as unknown as ReadonlyCatalog;
		const parse = jest.fn();
		const parser = new SearchArticleParser({
			parser: { parse },
			parserContextFactory: { fromArticle: async () => recordingContext() },
			resourceParseClient: undefined,
			remoteVersion: { version: "1.0.0" },
			tablesManager: {} as never,
		} as never);
		const warmCache = async () => {
			const entries = await new SearchCaches(undefined).cacheOf("/ws", "docs", "recipe");
			entries.put("/ws#docs/article", cached, { list: [], complete: true });
			return {
				entries,
				check: new DependencyCheck(async () => null),
				language: UiLanguage.ru,
				verifies: () => false,
				stale: [],
			};
		};

		it("comes from the cache with its parse, and with metadata of the live article", async () => {
			const { searchArticles, remoteSearchArticles } = await parser.getSearchArticles(
				"/ws",
				{} as never,
				catalog,
				[article],
				false,
				true,
				undefined,
				await warmCache(),
			);

			expect(parse).not.toHaveBeenCalled();
			expect(searchArticles[0]).toMatchObject({ title: "Cached title", children: [] });
			expect(searchArticles[0].items.ids).toEqual(new Set(["root", "text"]));
			expect(searchArticles[0].metadata).toMatchObject({
				refPath: "docs/article.md",
				properties: { Status: ["done"] },
			});
			expect(remoteSearchArticles[0].items).toEqual(cached.remoteItems);
		});

		describe("checked against a parse from scratch", () => {
			const freshContent = { editTree: { content: [] }, parsedContext: { getResourceManager: () => ({}) } };
			/** A cache whose entry was parsed from `text`, which the pass found unchanged, and whose every hit is checked. */
			const checkedCache = async (text: string) => {
				const entries = await new SearchCaches(undefined).cacheOf("/ws", "docs", "recipe");
				entries.put("/ws#docs/article", cached, { list: [articleDependency(article, text)], complete: true });
				return {
					entries,
					check: new DependencyCheck(async (dependency) => dependency.fingerprint),
					language: UiLanguage.ru,
					verifies: () => true,
					stale: [] as string[],
				};
			};
			const pass = (cache: Awaited<ReturnType<typeof checkedCache>>) =>
				parser.getSearchArticles("/ws", {} as never, catalog, [article], false, true, undefined, cache);

			beforeEach(() => parse.mockReset());

			it("reports an entry the same sources parse otherwise, and puts the fresh parse in its place", async () => {
				parse.mockResolvedValue(freshContent);
				const cache = await checkedCache("text");

				const { searchArticles } = await pass(cache);

				expect(cache.stale).toEqual(["/ws#docs/article"]);
				expect(searchArticles[0].title).toBe("Article");
				expect(cache.entries.entries().get("/ws#docs/article").value.title).toBe("Article");
			});

			it("puts the fresh parse in place of an entry whose source changed after the check, unreported", async () => {
				parse.mockResolvedValue(freshContent);
				const cache = await checkedCache("text before a pull");

				await pass(cache);

				expect(cache.stale).toEqual([]);
				expect(cache.entries.entries().get("/ws#docs/article").value.title).toBe("Article");
			});

			it("keeps the entry, unreported, when the fresh parse could not read everything", async () => {
				parse.mockRejectedValue(new Error("diagram server did not answer"));
				const cache = await checkedCache("text");

				const { searchArticles } = await pass(cache);

				expect(cache.stale).toEqual([]);
				expect(searchArticles[0].title).toBe("Cached title");
				expect(cache.entries.entries().get("/ws#docs/article").value).toBe(cached);
			});
		});
	});

	it("delegates resource file reading to the resource parse worker", async () => {
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/report.docx")),
			resolveStored: jest.fn(async () => null),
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

	it("hands the worker the file stored under the other Unicode form of the link's name", async () => {
		// the link spells «й» decomposed (NFD), the file is stored composed (NFC)
		const stored = new Path("/workspace/article/\u0439.docx");
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/\u0438\u0306.docx")),
			resolveStored: jest.fn(async () => ({ path: new Path("./\u0439.docx"), absolutePath: stored })),
		};
		const resourceParseClient = {
			parseResource: jest.fn(),
			parseResourceFile: jest.fn().mockResolvedValue({ hash: "new-hash", items: [] }),
		};
		const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
		} as unknown as Article;
		const catalog = { name: "catalog", props: { language: "none" } } as unknown as ReadonlyCatalog;

		await parser.parseResourceArticles(
			[new Path("\u0438\u0306.docx")],
			resourceManager as never,
			{ kind: "disk" } as never,
			"workspace",
			article,
			catalog,
			{},
			[],
			new MultiLock(),
		);

		expect(resourceParseClient.parseResourceFile).toHaveBeenCalledWith(
			expect.objectContaining({ source: { targets: [{ kind: "disk", path: stored.value }] } }),
			expect.any(Function),
		);
	});

	it("does not fall back to main-thread reading when worker cannot find a resource file", async () => {
		const resourceManager = {
			getContent: jest.fn(),
			getAbsolutePath: jest.fn(() => new Path("/workspace/article/missing.docx")),
			resolveStored: jest.fn(async () => null),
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
			resolveStored: jest.fn(async () => null),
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

	describe("a resource that is not parsed", () => {
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
		} as unknown as Article;
		const catalog = { name: "catalog", props: { language: "none" } } as unknown as ReadonlyCatalog;
		const parse = (
			parser: SearchArticleParser,
			resource: Path,
			resourceManager: unknown,
			payloads: unknown[] = [],
		) =>
			parser.parseResourceArticles(
				[resource],
				resourceManager as never,
				{ kind: "disk" } as never,
				"workspace",
				article,
				catalog,
				{},
				payloads as never,
				new MultiLock(),
			);

		it("indexes a file that fails to parse by its name and does not parse it again until it changes", async () => {
			const data = Buffer.from("encrypted workbook");
			const contentHash = String(XxHash.single(data));
			const resource = new Path("secret.xlsx");
			const resourceManager = {
				getContent: jest.fn().mockResolvedValue(data),
				getAbsolutePath: jest.fn(() => new Path("/workspace/article/secret.xlsx")),
				resolveStored: jest.fn().mockResolvedValue(null),
			};
			const resourceParseClient = {
				parseResource: jest.fn(),
				parseResourceFile: jest
					.fn()
					.mockRejectedValueOnce(new ResourceParseError("encrypted", undefined, String(XxHash.single(data)))),
			};
			const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);

			const first = await parse(parser, resource, resourceManager);
			const [file] = first.searchArticles;
			expect(file.metadata.hash).toBe(`spreadsheet@1:${contentHash}`);
			expect(file.items.entries.map((entry) => entry.text)).toEqual(["secret.xlsx"]);
			expect(resourceManager.getContent).not.toHaveBeenCalled();

			resourceParseClient.parseResourceFile.mockResolvedValueOnce({ hash: contentHash, items: undefined });
			const second = await parse(parser, resource, resourceManager, [{ id: file.id, metadata: file.metadata }]);
			expect(resourceParseClient.parseResourceFile).toHaveBeenLastCalledWith(
				expect.objectContaining({ knownHash: contentHash }),
				expect.any(Function),
			);
			expect(second.unchangedResources).toEqual([file.id]);

			const fixed = { entries: [{ id: "x", order: 0, isTitle: true, text: "fixed" }] };
			resourceParseClient.parseResourceFile.mockResolvedValueOnce({ hash: "456", items: fixed });
			const third = await parse(parser, resource, resourceManager, [{ id: file.id, metadata: file.metadata }]);
			expect(third.searchArticles.map((x) => [x.metadata.hash, x.items])).toEqual([["spreadsheet@1:456", fixed]]);
		});

		it("parses a file again on the next update when its parsing timed out", async () => {
			const resource = new Path("slow.xlsx");
			const resourceManager = {
				getContent: jest.fn(),
				getAbsolutePath: jest.fn(() => new Path("/workspace/article/slow.xlsx")),
				resolveStored: jest.fn().mockResolvedValue(null),
			};
			const resourceParseClient = {
				parseResource: jest.fn(),
				parseResourceFile: jest.fn().mockRejectedValueOnce(new Error("Worker task timed out after 60000ms")),
			};
			const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);

			const [file] = (await parse(parser, resource, resourceManager)).searchArticles;
			expect(file.items.entries.map((entry) => entry.text)).toEqual(["slow.xlsx"]);
			expect(resourceManager.getContent).not.toHaveBeenCalled();

			resourceParseClient.parseResourceFile.mockResolvedValueOnce({ hash: "789", items: undefined });
			await parse(parser, resource, resourceManager, [{ id: file.id, metadata: file.metadata }]);
			expect(resourceParseClient.parseResourceFile).toHaveBeenLastCalledWith(
				expect.objectContaining({ knownHash: undefined }),
				expect.any(Function),
			);
		});

		it("retries a timeout on the main-thread path too, and gives up after the last attempt", async () => {
			const data = Buffer.from("slow workbook");
			const resource = new Path("slow.xlsx");
			const resourceManager = { getContent: jest.fn().mockResolvedValue(data) };
			const resourceParseClient = {
				parseResource: jest.fn().mockRejectedValue(new Error("Worker task timed out")),
			};
			const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);
			const id = getResourceArticleId("workspace", article.logicPath, resource.nameWithExtension);

			const first = await parse(parser, resource, resourceManager);
			expect(first.searchArticles[0].metadata.hash).toBe("retry:1");

			const last = await parse(parser, resource, resourceManager, [{ id, metadata: { hash: "retry:2" } }]);
			expect(last.searchArticles[0].metadata.hash).toBe(`spreadsheet@1:${XxHash.single(data)}`);
		});

		it("parses a file again when its stored hash came from another parser version", async () => {
			const resourceParseClient = {
				parseResource: jest.fn(),
				parseResourceFile: jest.fn().mockResolvedValue({ hash: "123", items: undefined }),
			};
			const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);
			const resource = new Path("deck.pptx");
			const id = getResourceArticleId("workspace", article.logicPath, resource.nameWithExtension);
			const resourceManager = {
				getAbsolutePath: jest.fn(() => new Path("/workspace/article/deck.pptx")),
				resolveStored: jest.fn().mockResolvedValue(null),
			};

			await parse(parser, resource, resourceManager, [{ id, metadata: { hash: "name" } }]);
			await parse(parser, resource, resourceManager, [{ id, metadata: { hash: "presentation@0:123" } }]);

			expect(resourceParseClient.parseResourceFile).toHaveBeenCalledTimes(2);
			for (const [args] of resourceParseClient.parseResourceFile.mock.calls)
				expect(args.knownHash).toBeUndefined();
		});

		it("indexes a file of a format without a parser by its name without reading it", async () => {
			const resource = new Path("reglament.doc");
			const resourceManager = { exists: jest.fn().mockResolvedValue(true), getContent: jest.fn() };
			const resourceParseClient = { parseResource: jest.fn(), parseResourceFile: jest.fn() };
			const parser = new SearchArticleParser({ resourceParseClient, tablesManager: {} as never } as never);

			const first = await parse(parser, resource, resourceManager);
			const [file] = first.searchArticles;
			expect(file.items.entries.map((entry) => entry.text)).toEqual(["reglament.doc"]);
			expect(file.metadata.hash).toBe("name");

			const second = await parse(parser, resource, resourceManager, [{ id: file.id, metadata: file.metadata }]);
			expect(second.unchangedResources).toEqual([file.id]);
			expect(resourceManager.getContent).not.toHaveBeenCalled();
			expect(resourceParseClient.parseResourceFile).not.toHaveBeenCalled();
		});

		it("leaves out a link to a file that is not on disk", async () => {
			const resourceManager = { exists: jest.fn().mockResolvedValue(false) };
			const parser = new SearchArticleParser({
				resourceParseClient: { parseResource: jest.fn() },
				tablesManager: {} as never,
			} as never);

			expect((await parse(parser, new Path("gone.doc"), resourceManager)).searchArticles).toEqual([]);
		});
	});
});
