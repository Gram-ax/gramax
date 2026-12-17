import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { initBackendModules } from "@app/resolveModule/backend";
import { DependencyCheck } from "@core/ContentCache/ContentCache";
import {
	articleDependency,
	catalogSettingsDependency,
	type Dependency,
	dependencyId,
	fileDependency,
	fragmentDependency,
	missingArticle,
	propDependency,
} from "@core/ContentCache/Dependency";
import { snapshotOf, workspaceDependencies } from "@core/ContentCache/WorkspaceFingerprints";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import UiLanguage from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { ArticleParserContext } from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { SearchCaches } from "@ext/serach/modulith/cache/SearchCaches";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import type { SearchArticle } from "@ext/serach/modulith/SearchArticle";
import { TableDB } from "@ext/tableDB/table";
import type { Workspace } from "@ext/workspace/Workspace";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { SemVer } from "semver";

const article = (title: string, body: string, extraProps = "") => `---\ntitle: ${title}\n${extraProps}---\n\n${body}\n`;

const FIXTURE: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\nlanguage: ru\n",
	"docs/section/_index.md": article("Section", "", "variables:\n  product: Gramax\n"),
	"docs/section/main.md": article(
		"Main",
		[
			"Main text {% $product %}",
			'<fragment id="outer"/>',
			'<fragment id="absent"/>',
			"[include:./included.md]",
			"[include:./nowhere.md]",
			"[db-table:users:./tables.yaml]",
			"[db-diagram:./diagram.yaml]",
			"[mermaid:./flow.mermaid]",
		].join("\n\n"),
	),
	"docs/section/included.md": article("Included", "Included text"),
	"docs/section/tables.yaml": "users:\n  title: Users\n  fields:\n    id:\n      sqlType: int\n      primary: true\n",
	"docs/section/diagram.yaml": "schema: ./diagram-tables.yaml\ntables:\n  orders:\n    position: 0,0\n",
	"docs/section/diagram-tables.yaml": "orders:\n  title: Orders\n  fields:\n    id:\n      sqlType: int\n",
	"docs/section/flow.mermaid": "graph TD\n  A[Start] --> B[Finish]\n",
	"docs/section/plantuml.md": article("PlantUML", "[plant-uml:./sequence.puml]"),
	"docs/section/sequence.puml": "@startuml\nAlice -> Bob\n@enduml\n",
	"docs/section/scoped.md": article("Scoped", '<fragment id="far" type="workspace"/>'),
	"docs/.gramax/fragments/outer.md": article("Outer", 'Outer text\n\n<fragment id="inner"/>'),
	"docs/.gramax/fragments/inner.md": article("Inner", "Inner text"),
	"docs/section/conflict.md": article("Conflict", '<fragment id="table"/>\n\n[db-table:users:./tables.yaml]'),
	"docs/.gramax/fragments/table.md": article("Table", "[db-table:users:../../section/tables.yaml]"),
	"docs/section/wrapped.md": article("Wrapped", '<fragment id="wrapper"/>'),
	"docs/.gramax/fragments/wrapper.md": article("Wrapper", '<fragment id="far" type="workspace"/>'),
	"docs/section/unreadable.md": article("Unreadable", "[db-table:users:./unreadable.yaml]"),
	// A folder where the schema should be: it is there, and reading it fails.
	"docs/section/unreadable.yaml/keep": "",
};

/** Every change a dependency of `main.md` can see, one per source. */
const EDITS: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\nlanguage: en\n",
	"docs/section/_index.md": article("Section", "", "variables:\n  product: Gramax Docs\nsyntax: XML\n"),
	"docs/section/main.md": `${FIXTURE["docs/section/main.md"]}\nMore main text\n`,
	"docs/section/included.md": article("Included", "Included text, edited"),
	"docs/section/nowhere.md": article("Nowhere", "Now it is here"),
	"docs/section/tables.yaml": FIXTURE["docs/section/tables.yaml"].replace("Users", "Customers"),
	"docs/section/diagram.yaml": FIXTURE["docs/section/diagram.yaml"].replace("0,0", "10,10"),
	"docs/section/flow.mermaid": "graph TD\n  A[Begin] --> B[End]\n",
	"docs/section/diagram-tables.yaml": FIXTURE["docs/section/diagram-tables.yaml"].replace("Orders", "Purchases"),
	"docs/.gramax/fragments/outer.md": article("Outer", 'Outer text, edited\n\n<fragment id="inner"/>'),
	"docs/.gramax/fragments/inner.md": article("Inner", "Inner text, edited"),
	"docs/.gramax/fragments/absent.md": article("Absent", "Absent no more"),
};

const byKey = (list: Dependency[]) =>
	new Map(list.map((dependency) => [`${dependency.kind}\n${dependency.key}`, dependency]));

describe("search parse dependencies", () => {
	const parser = new MarkdownParser();
	const formatter = new MarkdownFormatter();
	let root: string;
	let fs: FileStructure;
	let docs: Catalog;
	let tables: TableDB;

	const write = (files: Record<string, string>) => {
		for (const [file, content] of Object.entries(files)) {
			mkdirSync(dirname(join(root, file)), { recursive: true });
			writeFileSync(join(root, file), content);
		}
	};

	const load = async () => {
		fs = new FileStructure(MountFileProvider.fromDefault(new Path(root)), false);
		docs = await fs.getCatalogByPath(new Path("docs"));
		forgetTables();
	};

	const contextFor = (catalog: Catalog, target: Article) =>
		new ArticleParserContext(
			target,
			catalog,
			Path.empty,
			UiLanguage.ru,
			"http://127.0.0.1:9",
			tables,
			(mail) => ({ id: mail, mail, name: mail }),
			null,
			null,
			fs.fp,
			parser,
			formatter,
		);

	const docsArticle = (path: string) =>
		docs.getContentItems().find((item) => item.ref.path.value === path) as Article;

	const searchParse = async (path: string) => {
		const searchParser = new SearchArticleParser({
			parser,
			parserContextFactory: {
				fromArticle: async (target: Article, catalog: Catalog) => contextFor(catalog, target),
				getDiagramRendererServerUrl: async () => "http://127.0.0.1:9",
			} as unknown as ParserContextFactory,
			resourceParseClient: undefined,
			tablesManager: tables,
		});
		const { dependencies } = await searchParser.createSearchArticle("/ws", fs.fp, docs, docsArticle(path), true);
		return dependencies;
	};

	const indexingParser = () =>
		new SearchArticleParser({
			parser,
			parserContextFactory: {
				fromArticle: async (target: Article, catalog: Catalog) => contextFor(catalog, target),
				getDiagramRendererServerUrl: async () => "http://127.0.0.1:9",
			} as unknown as ParserContextFactory,
			resourceParseClient: { parseResource: async () => undefined } as never,
			remoteVersion: new SemVer("1.0.0"),
			tablesManager: tables,
		});

	const indexedArticles = () =>
		["docs/section/main.md", "docs/section/included.md", "docs/section/conflict.md"].map(docsArticle);

	const onDisk = (file: string) => readFileSync(join(root, file));

	/** A fresh `TableDB`, as after a catalog change; the parses of fragments in memory stay. */
	const forgetTables = () => {
		tables = new TableDB(parser);
		tables.mountWorkspaceManager({
			current: () => ({ getFileProvider: () => fs.fp, path: () => "/ws" }),
			onCatalogChange: () => undefined,
		} as unknown as WorkspaceManager);
	};

	/** The test's one catalog, as a workspace holds it. */
	const workspace = () =>
		({
			getBaseCatalogByPath: (path: Path) =>
				path.value.startsWith("docs/") ? { upgrade: async () => docs } : undefined,
			getContextlessCatalog: async (name: string) => (name === docs.name ? docs : undefined),
			getFileProvider: () => fs.fp,
		}) as unknown as Workspace;

	const takenAgain = (list: Dependency[]) => {
		const currentOf = workspaceDependencies(snapshotOf(workspace()));
		return Promise.all(
			list.map(async (dependency) => ({
				...dependency,
				fingerprint: (await currentOf(dependency))?.fingerprint,
			})),
		);
	};

	const unavailableScope = () =>
		fs.articleScopes.register("workspace", {
			title: { ru: "области", en: "the scope" },
			resolve: () => Promise.reject(new Error("the scope source is unavailable")),
		});

	beforeAll(async () => {
		await initBackendModules();
		await XxHash.init();
	});

	beforeEach(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-parse-dependencies-"));
		write(FIXTURE);
		await load();
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	test("records each source of the article with the fingerprint of what it read, and each miss", async () => {
		const { list } = await searchParse("docs/section/main.md");

		const main = docsArticle("docs/section/main.md");
		const outer = await ArticleProvider.resolve(docs, "fragment", "outer");
		const inner = await ArticleProvider.resolve(docs, "fragment", "inner");
		const included = docsArticle("docs/section/included.md");
		expect(list).toEqual(
			expect.arrayContaining([
				articleDependency(main, await main.getContent()),
				propDependency(main.ref.path, "variables", { product: "Gramax" }),
				fragmentDependency(docs, undefined, "outer", outer),
				articleDependency(outer.article, await outer.article.getContent()),
				fragmentDependency(docs, undefined, "inner", inner),
				articleDependency(inner.article, await inner.article.getContent()),
				fragmentDependency(docs, undefined, "absent", null),
				articleDependency(included, await included.getContent()),
				missingArticle(new Path("docs/section/nowhere.md")),
				fileDependency(new Path("docs/section/tables.yaml"), onDisk("docs/section/tables.yaml")),
				fileDependency(new Path("docs/section/diagram.yaml"), onDisk("docs/section/diagram.yaml")),
				fileDependency(
					new Path("docs/section/diagram-tables.yaml"),
					onDisk("docs/section/diagram-tables.yaml"),
				),
				fileDependency(new Path("docs/section/flow.mermaid"), onDisk("docs/section/flow.mermaid")),
				catalogSettingsDependency(docs),
			]),
		);
	});

	test("changes the fingerprint of every source that changed", async () => {
		const before = byKey((await searchParse("docs/section/main.md")).list);
		write(EDITS);
		await load();
		const after = byKey((await searchParse("docs/section/main.md")).list);

		expect([...before.keys()].filter((key) => !after.has(key))).toEqual([]);
		const unchanged = [...before].filter(
			([key, dependency]) => after.get(key).fingerprint === dependency.fingerprint,
		);
		expect(unchanged.map(([key]) => key)).toEqual([
			// The fragments still resolve to the same files; their text is the article dependency of each.
			"fragment\ndocs\n\nouter",
			"fragment\ndocs\n\ninner",
		]);
	});

	test("takes every fingerprint again from the workspace, without parsing", async () => {
		for (const path of ["docs/section/main.md", "docs/section/included.md", "docs/section/conflict.md"]) {
			const { list, complete } = await searchParse(path);

			expect(complete).toBe(true);
			expect(await takenAgain(list)).toEqual(list);
		}
	});

	test("takes a different fingerprint again for exactly the sources that changed", async () => {
		const { list } = await searchParse("docs/section/main.md");
		write(EDITS);
		await load();

		const again = await takenAgain(list);

		const differ = list
			.filter((dependency, i) => again[i].fingerprint !== dependency.fingerprint)
			.map(dependencyId);
		const resolvedTheSame = ["fragment\ndocs\n\nouter", "fragment\ndocs\n\ninner"];
		expect(differ.sort()).toEqual(
			list
				.map(dependencyId)
				.filter((id) => !resolvedTheSame.includes(id))
				.sort(),
		);
	});

	test("replays the sources of a parse taken from memory", async () => {
		const outer = (await ArticleProvider.resolve(docs, "fragment", "outer")).article;
		const first = await searchParse("docs/section/main.md");
		const remembered = outer.parsedContent.peek();
		const second = await searchParse("docs/section/main.md");

		expect(outer.parsedContent.peek()).toBe(remembered);
		expect(byKey(second.list)).toEqual(byKey(first.list));
	});

	test("lists in the article's own parse what it read, nested fragments too, parsed fresh or taken from memory", async () => {
		const main = docsArticle("docs/section/main.md");
		const inner = await ArticleProvider.resolve(docs, "fragment", "inner");
		const read = [
			articleDependency(inner.article, await inner.article.getContent()),
			missingArticle(new Path("docs/section/nowhere.md")),
			fileDependency(new Path("docs/section/tables.yaml"), onDisk("docs/section/tables.yaml")),
			fileDependency(new Path("docs/section/diagram.yaml"), onDisk("docs/section/diagram.yaml")),
		];
		const parseMain = async () =>
			(await parser.parse(await main.getContent(), contextFor(docs, main))).dependencies.list;
		const outer = (await ArticleProvider.resolve(docs, "fragment", "outer")).article;

		expect(await parseMain()).toEqual(expect.arrayContaining(read));
		const remembered = outer.parsedContent.peek();
		expect(await parseMain()).toEqual(expect.arrayContaining(read));
		expect(outer.parsedContent.peek()).toBe(remembered);
	});

	test("is incomplete when a fragment in memory was built from another version of a file the article reads too", async () => {
		expect((await searchParse("docs/section/conflict.md")).complete).toBe(true);

		write({ "docs/section/tables.yaml": FIXTURE["docs/section/tables.yaml"].replace("Users", "Customers") });
		forgetTables();

		expect((await searchParse("docs/section/conflict.md")).complete).toBe(false);
	});

	test("retries an incomplete fragment parse and recovers when its scope becomes available", async () => {
		const unregister = unavailableScope();
		const wrapper = (await ArticleProvider.resolve(docs, "fragment", "wrapper")).article;

		expect((await searchParse("docs/section/wrapped.md")).complete).toBe(false);
		const remembered = wrapper.parsedContent.peek();
		expect((await searchParse("docs/section/wrapped.md")).complete).toBe(false);
		expect(wrapper.parsedContent.peek()).not.toBe(remembered);
		unregister();
		fs.articleScopes.register("workspace", { title: { en: "the scope" }, resolve: async () => null });
		expect((await searchParse("docs/section/wrapped.md")).complete).toBe(true);
	});

	test("parses a fragment again when its parse in memory does not say which text it was made from", async () => {
		const outer = await ArticleProvider.resolve(docs, "fragment", "outer");
		const text = await outer.article.getContent();
		await outer.article.parsedContent.write(() => parser.parse(text, contextFor(docs, outer.article)));

		const { list } = await searchParse("docs/section/main.md");

		expect(list).toContainEqual(articleDependency(outer.article, text));
		const remembered = await outer.article.parsedContent.read();
		expect(remembered.dependencies.list).toContainEqual(articleDependency(outer.article, text));
	});

	test("is complete when every source was read", async () => {
		expect((await searchParse("docs/section/main.md")).complete).toBe(true);
	});

	test("is incomplete when the diagram server did not answer", async () => {
		const server = jest.fn(async () => ({ ok: false, status: 502, text: async () => "Bad gateway" }));
		Reflect.set(globalThis, "fetch", server);
		try {
			expect((await searchParse("docs/section/plantuml.md")).complete).toBe(false);
			expect(server).toHaveBeenCalledWith("http://127.0.0.1:9/convert/plantuml", expect.anything());
		} finally {
			Reflect.deleteProperty(globalThis, "fetch");
		}
	});

	test("is incomplete when a table schema that is there failed to read", async () => {
		const { list, complete } = await searchParse("docs/section/unreadable.md");

		expect(complete).toBe(false);
		expect(list).toContainEqual(fileDependency(new Path("docs/section/unreadable.yaml"), null));
	});

	test("is incomplete when the scope of a fragment is unavailable", async () => {
		unavailableScope();

		expect((await searchParse("docs/section/scoped.md")).complete).toBe(false);
	});

	test("gives the index the same from the cache as from a fresh parse, the items left where they are", async () => {
		const searchParser = indexingParser();
		const articles = indexedArticles();
		const cache = {
			entries: await new SearchCaches(undefined).cacheOf("/ws", docs.name, "recipe"),
			check: new DependencyCheck(workspaceDependencies(snapshotOf(workspace()))),
			language: UiLanguage.ru,
			watchdogChecks: () => false,
			stale: [] as string[],
			indexed: new Map<string, string>(),
		};
		/** The index after it took a pass: each article's chunks under the hash they were sent with. */
		const indexOf = (searchArticles: SearchArticle["children"]): void => {
			for (const { id, itemsHash, children } of searchArticles) {
				if (itemsHash) cache.indexed.set(id, itemsHash);
				indexOf(children);
			}
		};
		const pass = async () => {
			const parsed = jest.spyOn(searchParser, "createSearchArticle");
			const { searchArticles, remoteSearchArticles, resourcesInfo } = await searchParser.getSearchArticles(
				"/ws",
				fs.fp,
				docs,
				articles,
				true,
				true,
				undefined,
				cache,
			);
			const parses = parsed.mock.calls.length;
			parsed.mockRestore();
			const resources = resourcesInfo.map(({ article, resources, properties }) => ({
				path: article.ref.path.value,
				resources: resources.map((resource) => resource.value),
				properties,
			}));
			return { parses, output: { searchArticles, remoteSearchArticles, resources } };
		};

		const fresh = await pass();
		indexOf(fresh.output.searchArticles);
		const cached = await pass();

		expect([fresh.parses, cached.parses]).toEqual([3, 0]);
		expect(fresh.output.resources.map((resource) => resource.path)).toEqual(
			articles.map((article) => article.ref.path.value),
		);
		const keptByIndex = (searchArticles: SearchArticle["children"]): unknown[] =>
			searchArticles.map(({ items: _, itemsHash: __, children, ...searchArticle }) => ({
				...searchArticle,
				keepIndexed: true,
				children: keptByIndex(children),
			}));
		expect(cached.output).toEqual({ ...fresh.output, searchArticles: keptByIndex(fresh.output.searchArticles) });
	});

	test("lists the resources of the articles in their order, whichever article is parsed first", async () => {
		const searchParser = indexingParser();
		const articles = indexedArticles();
		const parse = searchParser.createSearchArticle.bind(searchParser);
		jest.spyOn(searchParser, "createSearchArticle").mockImplementation(async (...args) => {
			const parsed = await parse(...args);
			if (args[3] === articles[0]) await new Promise((resolve) => setTimeout(resolve, 50));
			return parsed;
		});

		const { resourcesInfo } = await searchParser.getSearchArticles("/ws", fs.fp, docs, articles, true);

		expect(resourcesInfo.map(({ article }) => article.ref.path.value)).toEqual(
			articles.map((article) => article.ref.path.value),
		);
	});

	test("fingerprints a file the same whether it was read as text or as bytes", () => {
		const path = new Path("docs/section/tables.yaml");
		const text = FIXTURE["docs/section/tables.yaml"];

		expect(fileDependency(path, text)).toEqual(fileDependency(path, Buffer.from(text)));
	});
});
