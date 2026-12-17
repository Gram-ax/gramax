import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import clearArticlesContent from "@app/commands/elements/fragment/clearArticlesContent";
import { initBackendModules } from "@app/resolveModule/backend";
import type Context from "@core/Context/Context";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { Category } from "@core/FileStructue/Category/Category";
import FileStructure from "@core/FileStructue/FileStructure";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ArticleScope, ScopedArticleType } from "@ext/articleProvider/logic/ArticleScopes";
import UiLanguage from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { ArticleParserContext } from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { FragmentError } from "@ext/markdown/elements/fragment/edit/model/types";
import { getFragmentRenderData } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import { fragmentWordLayout } from "@ext/markdown/elements/fragment/word/fragment";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import FSTemplateEvents from "@ext/templates/logic/FSTemplateEvents";
import getTemplateProperties from "@ext/templates/logic/getTemplateProperties";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import type { AddOptionsWord, WordRenderContext } from "@ext/wordExport/options/WordTypes";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import type { JSONContent } from "@tiptap/core";

const article = (title: string, body: string, extraProps = "") => `---\ntitle: ${title}\n${extraProps}---\n\n${body}\n`;

const FIXTURE: Record<string, string> = {
	"own/.doc-root.yaml": "title: Own\n",
	"own/article.md": article("Article", "Article text"),
	"own/scope-template.md": article("Uses scope template", "", "template: shared-template\n"),
	"own/catalog-template.md": article("Uses catalog template", "", "template: both-template\n"),
	"own/.gramax/fragments/local.md": article("Local", "Local text"),
	"own/.gramax/fragments/both.md": article("Both", "Catalog both"),
	"own/.gramax/fragments/inner.md": article("Inner", "Wrong inner"),
	"own/.gramax/templates/both-template.md": article("Both template", "Catalog template text"),
	"tools/.doc-root.yaml": "title: Tools\n",
	"tools/fragments/_index.md": article("Fragments", ""),
	"tools/fragments/both.md": article("Both", "Scope both"),
	"tools/fragments/nested/_index.md": article("Nested", ""),
	"tools/fragments/nested/deep.md": article("Deep", 'Deep text\n\n![](./pic.png)\n\n<fragment id="inner"/>'),
	"tools/fragments/nested/pic.png": "png",
	"tools/.gramax/fragments/inner.md": article("Inner", "Owner inner"),
	"tools/templates/_index.md": article("Templates", ""),
	"tools/templates/shared-template.md": article(
		"Shared template",
		"Scope template text",
		"customProperties:\n  - name: status\n    type: Enum\n    values: [draft]\n",
	),
	"tools/templates/both-template.md": article("Both template", "Scope template text"),
	"tools/fragments/self.md": article("Self", 'Self text\n\n<fragment id="self" type="workspace"/>'),
	"tools/fragments/mutual-a.md": article("Mutual A", 'Mutual A text\n\n<fragment id="mutual-b" type="workspace"/>'),
	"tools/fragments/mutual-b.md": article("Mutual B", 'Mutual B text\n\n<fragment id="mutual-a" type="workspace"/>'),
	"own/uses-self.md": article("Uses self", '<fragment id="self" type="workspace"/>'),
	"own/uses-missing.md": article("Uses missing", 'Before\n\n<fragment id="missing"/>'),
	"own/filled-template.md": article("Filled template", "Own text", "template: shared-template\n"),
	"own/uses-race.md": article("Uses race", '<fragment id="race"/>'),
	"own/.gramax/fragments/race.md": article("Race", "Race text v1"),
	"own/.gramax/fragments/cross-c.md": article("Cross C", 'Cross C text\n\n<fragment id="cross-d"/>'),
	"own/.gramax/fragments/cross-d.md": article("Cross D", 'Cross D text\n\n<fragment id="cross-c"/>'),
	"tools/fragments/loop-scope.md": article("Loop scope", 'Loop scope text\n\n<fragment id="loop-catalog"/>'),
	"tools/.gramax/fragments/loop-catalog.md": article(
		"Loop catalog",
		'Loop catalog text\n\n<fragment id="loop-scope" type="workspace"/>',
	),
	"tools/fragments/changing.md": article("Changing", "Changing v1"),
	"tools/templates/changing-template.md": article("Changing template", "Template v1"),
	"own/.gramax/fragments/via.md": article("Via", 'Via text\n\n<fragment id="changing" type="workspace"/>'),
	"own/uses-changing.md": article("Uses changing", '<fragment id="changing" type="workspace"/>'),
	"own/uses-via.md": article("Uses via", '<fragment id="via"/>'),
	"own/uses-via-too.md": article("Uses via too", '<fragment id="via"/>'),
	"own/uses-changing-template.md": article("Uses changing template", "", "template: changing-template\n"),
};

const SCOPE_TITLE = { ru: "тестовой области", en: "the test scope" };

const failingScope: ArticleScope = {
	title: SCOPE_TITLE,
	resolve: () => Promise.reject(new Error("the scope source is unavailable")),
};

const findById = (category: Category, id: string): Article | null => {
	for (const item of category.items) {
		if (item.type === ItemType.article && item.getFileName() === id) return item as Article;
		if (item.type !== ItemType.category) continue;
		const nested = findById(item as Category, id);
		if (nested) return nested;
	}
	return null;
};

const groupScope = (tools: Catalog): ArticleScope => ({
	title: SCOPE_TITLE,
	resolve: async (type: ScopedArticleType, id: string) => {
		const groupName = type === "fragment" ? "fragments" : "templates";
		const group = tools.getRootCategory().items.find((item) => item.getFileName() === groupName) as Category;
		const found = findById(group, id);
		return found ? { article: found, owner: tools } : null;
	},
});

describe("fragments and templates resolved through a registered scope", () => {
	const parser = new MarkdownParser();
	const formatter = new MarkdownFormatter();
	let root: string;
	let fs: FileStructure;
	let own: Catalog;
	let tools: Catalog;

	const contextFor = (catalog: Catalog, target: Article) =>
		new ArticleParserContext(
			target,
			catalog,
			Path.empty,
			UiLanguage.ru,
			undefined,
			null,
			(mail) => ({ id: mail, mail, name: mail }),
			null,
			null,
			fs.fp,
			parser,
			formatter,
		);

	const parserContextFactory = {
		fromArticle: async (target: Article, catalog: Catalog) => contextFor(catalog, target),
	} as unknown as ParserContextFactory;
	const ctx = {} as Context;
	const open = (target: Article, catalog: Catalog) =>
		parseContent(target, catalog, ctx, parser, parserContextFactory);
	const cachedText = (target: Article) => target.parsedContent.read((p) => (p ? JSON.stringify(p.tree) : ""));

	const ownArticle = (name: string) => own.getContentItems().find((item) => item.getFileName() === name);

	const parseFragment = async (markup: string) => {
		const target = ownArticle("article");
		const { tree } = await parser.parse(markup, contextFor(own, target));
		return tree.content[0].attrs as {
			content: unknown;
			error?: FragmentError;
			title: string;
			foreign: boolean;
			owner: string;
		};
	};

	const renderedText = (content: unknown) => JSON.stringify(content);

	beforeAll(async () => {
		await initBackendModules();
		root = mkdtempSync(join(tmpdir(), "gx-article-scopes-"));
		for (const [file, content] of Object.entries(FIXTURE)) {
			mkdirSync(dirname(join(root, file)), { recursive: true });
			writeFileSync(join(root, file), content);
		}
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	beforeEach(async () => {
		fs = new FileStructure(MountFileProvider.fromDefault(new Path(root)), false);
		const templates = new FSTemplateEvents();
		templates.withParser(parser, formatter, null);
		templates.mount(fs);
		own = await fs.getCatalogByPath(new Path("own"));
		tools = await fs.getCatalogByPath(new Path("tools"));
	});

	describe("closing the catalog fragment editor", () => {
		const clear = async (fragmentId: string) => {
			Reflect.set(clearArticlesContent, "_app", {
				wm: { current: () => ({ getCatalog: async () => own }) },
				sitePresenterFactory: {
					fromContext: () => ({
						parseAllItems: async (catalog: Catalog) => {
							for (const target of catalog.getContentItems()) await open(target, catalog);
						},
					}),
				},
			});
			await clearArticlesContent.do({ catalogName: own.name, fragmentId, ctx });
		};

		test("does not parse unopened articles to invalidate a fragment", async () => {
			await open(ownArticle("uses-race"), own);

			await clear("race");

			expect(await ownArticle("article").parsedContent.isNull()).toBe(true);
			expect(await ownArticle("uses-race").parsedContent.isNull()).toBe(true);
		});

		test("reopens dependent articles with the edited content and retains unrelated parses", async () => {
			const dependent = ownArticle("uses-race");
			await open(dependent, own);
			const unrelated = await open(ownArticle("article"), own);
			const provider = own.customProviders.fragmentProvider;
			try {
				await provider.updateContent(
					"race",
					{ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Edited body" }] }] },
					formatter,
					parserContextFactory,
					parser,
					ctx,
				);

				await clear("race");

				expect(await ownArticle("article").parsedContent.read()).toBe(unrelated);
				expect(JSON.stringify((await open(dependent, own)).tree)).toContain("Edited body");
			} finally {
				writeFileSync(join(root, "own/.gramax/fragments/race.md"), FIXTURE["own/.gramax/fragments/race.md"]);
			}
		});
	});

	describe("lookup", () => {
		test("a fragment without type is found in its own catalog first", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const resolved = await ArticleProvider.resolve(own, "fragment", "both");

			expect(resolved.owner).toBe(own);
			expect(resolved.article.ref.path.value).toBe("own/.gramax/fragments/both.md");
		});

		test("a fragment missing from its catalog is found in the scope, deep in the group", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const resolved = await ArticleProvider.resolve(own, "fragment", "deep");

			expect(resolved.owner).toBe(tools);
			expect(resolved.article.ref.path.value).toBe("tools/fragments/nested/deep.md");
		});

		test("a fragment with a scope goes straight to the scope", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const resolved = await ArticleProvider.resolve(own, "fragment", "both", "workspace");

			expect(resolved.owner).toBe(tools);
			expect(resolved.article.ref.path.value).toBe("tools/fragments/both.md");
		});

		test("nothing is found in a scope that is not registered", async () => {
			expect(await ArticleProvider.resolve(own, "fragment", "deep")).toBeNull();
			expect(await ArticleProvider.resolve(own, "fragment", "deep", "workspace")).toBeNull();
		});

		test("the scope reads through its own function, not the working tree", async () => {
			const onDisk = findById(tools.getRootCategory(), "deep");
			const fromElsewhere = new Article({
				ref: onDisk.ref,
				parent: null,
				props: { title: "Deep" },
				content: "Text from another source",
				logicPath: onDisk.logicPath,
				fs,
				lastModified: 0,
			});
			fs.articleScopes.register("workspace", {
				title: SCOPE_TITLE,
				resolve: async (_, id) => (id === "deep" ? { article: fromElsewhere, owner: tools } : null),
			});

			const attrs = await parseFragment('<fragment id="deep" type="workspace"/>');

			expect(renderedText(attrs.content)).toContain("Text from another source");
			expect(renderedText(attrs.content)).not.toContain("Deep text");
		});
	});

	describe("owner context", () => {
		test("a scope fragment renders, and its nested fragment without type comes from the owner catalog", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const attrs = await parseFragment('<fragment id="deep" type="workspace" branch="master"/>');

			expect(attrs.error).toBeNull();
			expect(attrs.foreign).toBe(true);
			expect(attrs.owner).toBe("tools");
			expect(renderedText(attrs.content)).toContain("Deep text");
			expect(renderedText(attrs.content)).toContain("Owner inner");
			expect(renderedText(attrs.content)).toContain(
				'"content":[{"type":"paragraph","content":[{"type":"text","text":"Owner inner"}]}],"error":null,"owner":"tools"',
			);
			expect(renderedText(attrs.content)).not.toContain("Wrong inner");
		});

		test("an image inside a scope fragment resolves in the owner catalog", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			await parseFragment('<fragment id="deep" type="workspace"/>');

			const deep = findById(tools.getRootCategory(), "deep");
			const resourceManager = await deep.parsedContent.read((p) => p.parsedContext.getResourceManager());

			expect(resourceManager.rootPath.value).toBe("tools");
			expect(resourceManager.getAbsolutePath(new Path("./pic.png")).value).toBe("tools/fragments/nested/pic.png");
			expect(await resourceManager.exists(new Path("./pic.png"))).toBe(true);
		});

		test("many concurrent lookups of a fragment already parsed parse nothing again", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			await parseFragment('<fragment id="deep" type="workspace"/>');
			const articleContext = contextFor(own, ownArticle("article"));
			const resolved = await ArticleProvider.resolve(own, "fragment", "deep", "workspace");
			const parse = jest.spyOn(parser, "parse");

			const lookups = Array.from({ length: 10 }, () => [
				getWordResourceManager({ fragment: resolved }, {
					parserContext: articleContext,
				} as unknown as WordRenderContext),
				getFragmentRenderData("deep", resolved.article, articleContext.createContext(resolved.article, tools)),
			]).flat();
			await Promise.all(lookups);

			expect(parse).not.toHaveBeenCalled();
		});

		test("DOCX export takes the images of a scope fragment, and of fragments nested in it, from the owner", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const target = ownArticle("article");
			const articleContext = contextFor(own, target);
			const articleResources = (
				await parser.parse("Article text", articleContext)
			).parsedContext.getResourceManager();

			const seen: AddOptionsWord[] = [];
			const state = {
				renderBlock: async (_: unknown, addOptions: AddOptionsWord) => {
					seen.push(addOptions);
					return [];
				},
			} as unknown as WordSerializerState;
			const wordRenderContext = { catalog: own, parserContext: articleContext } as unknown as WordRenderContext;
			const fragmentNode = (attrs: Record<string, unknown>): JSONContent => ({
				type: "fragment",
				attrs: { ...attrs, content: [{ type: "paragraph" }] },
			});

			await fragmentWordLayout({
				state,
				tag: fragmentNode({ id: "deep", type: "workspace" }),
				addOptions: undefined as AddOptionsWord,
				wordRenderContext,
			});
			await fragmentWordLayout({
				state,
				tag: fragmentNode({ id: "inner" }),
				addOptions: seen[0],
				wordRenderContext,
			});

			expect(seen[0].fragment.owner).toBe(tools);
			expect(seen[1].fragment.article.ref.path.value).toBe("tools/.gramax/fragments/inner.md");

			const resourceManager = await getWordResourceManager(seen[0], {
				parserContext: articleContext,
				resourceManager: articleResources,
			} as unknown as WordRenderContext);
			expect(resourceManager).not.toBe(articleResources);
			expect(resourceManager.getAbsolutePath(new Path("./pic.png")).value).toBe("tools/fragments/nested/pic.png");
		});
	});

	describe("templates", () => {
		test("a template missing from the catalog is taken from the scope", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			expect(await ownArticle("scope-template").getContent()).toContain("Scope template text");
			expect(await getTemplateProperties(own, "shared-template")).toEqual([
				{ name: "status", type: "Enum", values: ["draft"] },
			]);
		});

		test("a template whose scope fails to read leaves the article empty, as a missing one does", async () => {
			fs.articleScopes.register("workspace", {
				title: SCOPE_TITLE,
				resolve: () => Promise.reject(new Error("the scope source is unavailable")),
			});

			expect(await ownArticle("scope-template").getContent()).toBe("");
			expect(await getTemplateProperties(own, "shared-template")).toEqual([]);
		});

		test("an article that already has its content does not look its template up", async () => {
			const scope = groupScope(tools);
			const resolve = jest.spyOn(scope, "resolve");
			fs.articleScopes.register("workspace", scope);

			expect(await ownArticle("filled-template").getContent()).toBe("Own text");
			expect(resolve).not.toHaveBeenCalled();
		});

		test("a template of the catalog wins over the scope", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			expect(await ownArticle("catalog-template").getContent()).toContain("Catalog template text");
		});
	});

	describe("fragments that include each other, through the entry points that parse under the lock", () => {
		const within = (ms: number) =>
			new Promise((_, reject) => setTimeout(() => reject(new Error(`still waiting after ${ms} ms`)), ms));

		test("a parse keeps its returned tree when another root updates the shared cache", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const a = findById(tools.getRootCategory(), "mutual-a");
			const b = findById(tools.getRootCategory(), "mutual-b");
			let entered: () => void;
			let release: () => void;
			const started = new Promise<void>((resolve) => {
				entered = resolve;
			});
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			const parse = MarkdownParser.prototype.parse.bind(parser);
			const spy = jest.spyOn(parser, "parse").mockImplementation(async (content, context, url) => {
				if (context?.getArticle() === b && context.getEmbeddingChain().length === 1) {
					entered();
					await gate;
				}
				return parse(content, context, url);
			});
			const openingB = open(b, tools);
			try {
				await Promise.race([started, within(5000)]);
				const openedA = await open(a, tools);
				release();
				const openedB = await openingB;
				expect(JSON.stringify(openedA.tree)).toContain("Mutual B text");
				expect(JSON.stringify(openedB.tree)).toContain("Mutual A text");
			} finally {
				release();
				spy.mockRestore();
			}
		});

		test("two scope fragments that include each other, opened at once, both open", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const a = findById(tools.getRootCategory(), "mutual-a");
			const b = findById(tools.getRootCategory(), "mutual-b");

			const [openedA, openedB] = (await Promise.race([
				Promise.all([open(a, tools), open(b, tools)]),
				within(5000),
			])) as [Awaited<ReturnType<typeof open>>, Awaited<ReturnType<typeof open>>];

			expect(JSON.stringify(openedA.tree)).toContain("Mutual B text");
			expect(JSON.stringify(openedB.tree)).toContain("Mutual A text");
		});

		test("two catalog fragments that include each other, opened in the fragment editor at once, both open", async () => {
			const provider = own.customProviders.fragmentProvider;
			const tree = (id: string) => provider.getTree(id, parser, parserContextFactory, ctx);

			const [c, d] = (await Promise.race([
				Promise.all([tree("cross-c"), tree("cross-d")]),
				within(5000),
			])) as JSONContent[];

			expect(JSON.stringify(c)).toContain("Cross D text");
			expect(JSON.stringify(d)).toContain("Cross C text");
		});

		test("a fragment changed on disk while an article parses it is not cached from the old text", async () => {
			const race = await own.customProviders.fragmentProvider.getArticle("race");
			const racePath = join(root, "own/.gramax/fragments/race.md");
			const readOld = race.getContent.bind(race);
			let reached: () => void;
			let release: () => void;
			const reachedRead = new Promise<void>((resolve) => {
				reached = resolve;
			});
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			jest.spyOn(race, "getContent").mockImplementationOnce(async () => {
				const text = await readOld();
				reached();
				await gate;
				return text;
			});

			try {
				const opening = open(ownArticle("uses-race"), own);
				await reachedRead;
				writeFileSync(racePath, article("Race", "Race text v2"));
				const reload = race.reloadFromDisk();
				release();
				await Promise.all([opening, reload]);

				expect(await cachedText(race)).not.toContain("Race text v1");
				const again = await parseFragment('<fragment id="race"/>');
				expect(renderedText(again.content)).toContain("Race text v2");
			} finally {
				writeFileSync(racePath, article("Race", "Race text v1"));
			}
		});

		test("search indexes a fragment that includes itself once and finishes", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const usesSelf = ownArticle("uses-self");
			await open(usesSelf, own);
			const search = new SearchArticleParser({
				parser,
				parserContextFactory,
				resourceParseClient: undefined,
				tablesManager: null,
			});

			const { searchArticles } = (await Promise.race([
				search.getSearchArticles("workspace", fs.fp, own, [usesSelf], false, false),
				within(5000),
			])) as Awaited<ReturnType<SearchArticleParser["getSearchArticles"]>>;

			const indexed = JSON.stringify(searchArticles);
			expect(indexed.split("Self text")).toHaveLength(2);
		});
	});

	describe("fragments that include themselves", () => {
		const cycleOf = (id: string, path: string) => JSON.stringify({ reason: "cycle", id, path });

		test("a fragment that includes itself renders once, with the inner copy as an error", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const attrs = await parseFragment('<fragment id="self" type="workspace"/>');

			expect(renderedText(attrs.content)).toContain("Self text");
			expect(renderedText(attrs.content)).toContain(cycleOf("self", "fragments/self.md"));
		});

		test("the fragment opened as an article of its own catalog does not wait for itself", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const self = findById(tools.getRootCategory(), "self");

			await self.parsedContent.write(async () => parser.parse(await self.getContent(), contextFor(tools, self)));

			const content = await self.parsedContent.read((p) => JSON.stringify(p.tree));
			expect(content).toContain(cycleOf("self", "fragments/self.md"));
		});

		test("a loop through a catalog fragment and a scope fragment stops where it closes", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const attrs = await parseFragment('<fragment id="loop-scope" type="workspace"/>');

			expect(renderedText(attrs.content)).toContain("Loop scope text");
			expect(renderedText(attrs.content)).toContain("Loop catalog text");
			expect(renderedText(attrs.content)).toContain(cycleOf("loop-scope", "fragments/loop-scope.md"));
		});

		test("two articles entering the same loop at different fragments at once both finish", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const toolsArticle = findById(tools.getRootCategory(), "both");
			const fromTools = parser.parse('<fragment id="loop-catalog"/>', contextFor(tools, toolsArticle));

			const [fromOwn] = await Promise.all([
				parseFragment('<fragment id="loop-scope" type="workspace"/>'),
				fromTools,
			]);

			expect(renderedText(fromOwn.content)).toContain("Loop catalog text");
		});

		test("a scope that returns a new article on every lookup still stops at the repeated path", async () => {
			const echo = findById(tools.getRootCategory(), "self");
			const resolve = jest.fn(async () => ({
				article: new Article({
					ref: echo.ref,
					parent: null,
					props: { title: "Echo" },
					content: 'Echo text\n\n<fragment id="self" type="workspace"/>',
					logicPath: echo.logicPath,
					fs,
					lastModified: 0,
				}),
				owner: tools,
			}));
			fs.articleScopes.register("workspace", { title: SCOPE_TITLE, resolve });

			const attrs = await parseFragment('<fragment id="self" type="workspace"/>');

			expect(renderedText(attrs.content)).toContain("Echo text");
			expect(renderedText(attrs.content)).toContain(cycleOf("self", "fragments/self.md"));
			expect(resolve).toHaveBeenCalledTimes(2);
		});
	});

	describe("articles that take content from a scope", () => {
		const DEPENDENTS = ["uses-changing", "uses-via", "uses-via-too", "uses-changing-template"];

		const openAll = async () => {
			for (const name of [...DEPENDENTS, "article"]) await open(ownArticle(name), own);
		};

		const changeScope = async () => {
			await findById(tools.getRootCategory(), "changing").updateContent("Changing v2");
			await findById(tools.getRootCategory(), "changing-template").updateContent("Template v2");
		};

		const restoreScope = () => {
			writeFileSync(join(root, "tools/fragments/changing.md"), article("Changing", "Changing v1"));
			writeFileSync(
				join(root, "tools/templates/changing-template.md"),
				article("Changing template", "Template v1"),
			);
		};

		test("a change of the scope marks stale the parses that took from it, directly or through a fragment", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			await openAll();
			const via = await own.customProviders.fragmentProvider.getArticle("via");

			expect(fs.articleScopes.invalidate("workspace")).toBe(DEPENDENTS.length + 1);

			expect(DEPENDENTS.map((name) => ownArticle(name).isParseStale())).toEqual(DEPENDENTS.map(() => true));
			expect(via.isParseStale()).toBe(true);
			expect(ownArticle("article").isParseStale()).toBe(false);
			for (const name of DEPENDENTS) expect(await cachedText(ownArticle(name))).not.toBe("");
		});

		test("the next parse after a change shows it; an article that embeds nothing keeps its parse", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			await openAll();
			const plain = await open(ownArticle("article"), own);

			try {
				await changeScope();
				fs.articleScopes.invalidate("workspace");

				for (const name of ["uses-changing", "uses-via", "uses-via-too"]) {
					const shown = JSON.stringify((await open(ownArticle(name), own)).tree);
					expect(shown).toContain("Changing v2");
					expect(shown).not.toContain("Changing v1");
				}
				expect(JSON.stringify((await open(ownArticle("uses-changing-template"), own)).tree)).toContain(
					"Template v2",
				);
				expect(await open(ownArticle("article"), own)).toBe(plain);
			} finally {
				restoreScope();
			}
		});

		test("a change that lands while an article is asking the scope leaves that parse stale", async () => {
			const scope = groupScope(tools);
			let asked: () => void;
			let release: () => void;
			const asking = new Promise<void>((resolve) => {
				asked = resolve;
			});
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			fs.articleScopes.register("workspace", {
				title: SCOPE_TITLE,
				resolve: async (type, id) => {
					asked();
					await gate;
					return scope.resolve(type, id);
				},
			});
			const target = ownArticle("uses-changing");

			const opening = open(target, own);
			await asking;
			fs.articleScopes.invalidate("workspace");
			release();
			await opening;

			expect(target.isParseStale()).toBe(true);
		});

		test("search indexes what an article shows now, not its stale parse", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const usesChanging = ownArticle("uses-changing");
			await open(usesChanging, own);
			const search = new SearchArticleParser({
				parser,
				parserContextFactory,
				resourceParseClient: undefined,
				tablesManager: null,
			});

			try {
				await changeScope();
				fs.articleScopes.invalidate("workspace");
				const { searchArticles } = await search.getSearchArticles(
					"workspace",
					fs.fp,
					own,
					[usesChanging],
					false,
					false,
				);

				expect(JSON.stringify(searchArticles)).toContain("Changing v2");
				expect(JSON.stringify(searchArticles)).not.toContain("Changing v1");
			} finally {
				restoreScope();
			}
		});
	});

	describe("render error", () => {
		test("a missing catalog fragment shows the path it was expected at", async () => {
			const attrs = await parseFragment('<fragment id="nope"/>');

			expect(attrs.content).toBeNull();
			expect(attrs.error).toEqual({ reason: "not-found", id: "nope", path: ".gramax/fragments/nope.md" });
		});

		test("a fragment of the article's own catalog is not foreign", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));

			const attrs = await parseFragment('<fragment id="local"/>');

			expect(renderedText(attrs.content)).toContain("Local text");
			expect(attrs.foreign).toBe(false);
		});

		test("a fragment without id asks no scope and carries no path", async () => {
			const scope = { title: SCOPE_TITLE, resolve: jest.fn(async () => null) };
			fs.articleScopes.register("workspace", scope);

			const attrs = await parseFragment("<fragment/>");

			expect(attrs.content).toBeNull();
			expect(attrs.error).toBeNull();
			expect(scope.resolve).not.toHaveBeenCalled();
		});

		test("a fragment found nowhere names the scope, and the catalog path when the catalog was searched", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const expected = {
				reason: "not-found-in-scopes",
				id: "nope",
				scopes: [{ name: "workspace", title: SCOPE_TITLE }],
			};
			const withPath = { ...expected, path: ".gramax/fragments/nope.md" };

			expect((await parseFragment('<fragment id="nope"/>')).error).toEqual(withPath);
			expect((await parseFragment('<fragment id="nope" type="catalog"/>')).error).toEqual(withPath);
			expect((await parseFragment('<fragment id="nope" type="workspace"/>')).error).toEqual(expected);
		});

		test("a scope that is not registered is named in the error", async () => {
			expect((await parseFragment('<fragment id="qqqq" type="workspace"/>')).error).toEqual({
				reason: "unknown-scope",
				id: "qqqq",
				scope: "workspace",
			});
		});

		test("a fragment that fails to render shows its real path", async () => {
			fs.articleScopes.register("workspace", groupScope(tools));
			const local = await own.customProviders.fragmentProvider.getArticle("local");
			jest.spyOn(local, "getContent").mockRejectedValueOnce(new Error("unreadable"));
			const deep = findById(tools.getRootCategory(), "deep");
			jest.spyOn(deep, "getContent").mockRejectedValueOnce(new Error("unreadable"));

			expect((await parseFragment('<fragment id="local"/>')).error).toEqual({
				reason: "failed",
				path: ".gramax/fragments/local.md",
			});
			expect((await parseFragment('<fragment id="deep" type="workspace"/>')).error).toEqual({
				reason: "failed",
				path: "fragments/nested/deep.md",
			});
		});

		test("a scope that fails to read names the fragment and the scope instead of breaking the article", async () => {
			fs.articleScopes.register("workspace", failingScope);
			const expected = { reason: "unavailable", id: "qqqq", scopes: [{ name: "workspace", title: SCOPE_TITLE }] };

			expect((await parseFragment('<fragment id="qqqq" type="workspace"/>')).error).toEqual(expected);
			expect((await parseFragment('<fragment id="qqqq"/>')).error).toEqual(expected);
		});

		test("a scope whose content has not come yet says so in its own words, not that the fragment is missing", async () => {
			const loading = { state: "loading" as const, text: { ru: "{{id}} появится", en: "{{id}} will appear" } };
			fs.articleScopes.register("workspace", { ...groupScope(tools), notReady: async () => loading });
			const expected = { reason: "scope-not-ready", id: "qqqq", ...loading };

			expect((await parseFragment('<fragment id="qqqq" type="workspace"/>')).error).toEqual(expected);
			expect((await parseFragment('<fragment id="qqqq"/>')).error).toEqual(expected);
			expect(renderedText((await parseFragment('<fragment id="deep" type="workspace"/>')).content)).toContain(
				"Deep text",
			);
		});

		test("a scope that has its content names a fragment it lacks as missing", async () => {
			const notReady = jest.fn(async () => null);
			fs.articleScopes.register("workspace", { ...groupScope(tools), notReady });

			expect((await parseFragment('<fragment id="qqqq" type="workspace"/>')).error).toEqual({
				reason: "not-found-in-scopes",
				id: "qqqq",
				scopes: [{ name: "workspace", title: SCOPE_TITLE }],
			});
			expect(notReady).toHaveBeenCalled();
		});

		test("a scope that fails to read does not fail a DOCX export or search indexing", async () => {
			fs.articleScopes.register("workspace", failingScope);
			const usesMissing = ownArticle("uses-missing");
			await open(usesMissing, own);
			const search = new SearchArticleParser({
				parser,
				parserContextFactory,
				resourceParseClient: undefined,
				tablesManager: null,
			});
			const wordRenderContext = {
				catalog: own,
				parserContext: contextFor(own, usesMissing),
			} as unknown as WordRenderContext;
			const renderBlock = jest.fn(async () => []);

			await expect(
				search.getSearchArticles("workspace", fs.fp, own, [usesMissing], false, false),
			).resolves.toBeDefined();
			await expect(
				fragmentWordLayout({
					state: { renderBlock } as unknown as WordSerializerState,
					tag: { type: "fragment", attrs: { id: "missing", content: [{ type: "paragraph" }] } },
					addOptions: undefined as AddOptionsWord,
					wordRenderContext,
				}),
			).resolves.toEqual([]);
			expect(renderBlock).toHaveBeenCalledWith({ type: "paragraph" }, { fragment: null });
		});

		test("marks parse and material usages incomplete when an earlier scope is not ready and a later scope resolves the fragment", async () => {
			const loading = { state: "loading" as const, text: { ru: "{{id}} появится", en: "{{id}} will appear" } };
			fs.articleScopes.register("early", {
				title: SCOPE_TITLE,
				resolve: async () => null,
				notReady: async () => loading,
			});
			fs.articleScopes.register("workspace", groupScope(tools));

			const target = ownArticle("article");
			const parsed = await parser.parse('<fragment id="deep"/>', contextFor(own, target));
			expect(parsed.dependencies.complete).toBe(false);

			const search = new SearchArticleParser({
				parser,
				parserContextFactory,
				resourceParseClient: undefined,
				tablesManager: null,
			});
			const created = await search.createSearchArticle(
				"workspace",
				fs.fp,
				own,
				ownArticle("uses-missing"),
				false,
				false,
				undefined,
				UiLanguage.ru,
				true,
				"material-usages",
			);
			expect(created.materialUsagesAvailable).toBe(false);
			expect(created.dependencies.complete).toBe(false);

			const usesFallback = new Article({
				ref: { path: new Path("own/uses-fallback.md"), storageId: "" },
				parent: null,
				props: { title: "Uses fallback" },
				content: '<fragment id="deep"/>',
				logicPath: "own/uses-fallback",
				fs: null,
				lastModified: 0,
			});
			const fallbackCreated = await search.createSearchArticle(
				"workspace",
				fs.fp,
				own,
				usesFallback,
				false,
				false,
				undefined,
				UiLanguage.ru,
				true,
				"material-usages",
			);
			expect(fallbackCreated.materialUsagesAvailable).toBe(false);
			expect(fallbackCreated.dependencies.complete).toBe(false);
		});
	});
});
