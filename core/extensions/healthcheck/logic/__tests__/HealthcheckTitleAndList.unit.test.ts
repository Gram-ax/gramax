import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { RwLock } from "@core/utils/rwlock";
import Healthcheck from "@ext/healthcheck/logic/Healthcheck";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";

const EDITOR_URL = "https://app.gram.ax";

type Links = { resources: Path[]; linkResources: { resource: Path; hash?: string }[] };

const parsed = (links: Links = { resources: [], linkResources: [] }, tree: unknown = null) => ({
	parsedContext: {
		getLinkManager: () => links,
		getResourceManager: () => ({ resources: [], exists: () => true, getAbsolutePath: (path: Path) => path }),
		icons: [],
	},
	tree,
});

const makeItem = (logicPath: string, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
	({
		props,
		logicPath,
		type: ItemType.article,
		getTitle: () => (props.title as string) || "Untitled",
		getFileName: () => logicPath.split("/").pop(),
		ref: { path: { value: `${logicPath}.md` } },
		getContent: async () => "Text of the article.",
		parsedContent: { read: async (fn: (content: unknown) => unknown) => fn(parsed()) },
		...extra,
	}) as unknown as Article;

const makeCatalog = (items: Article[], root: unknown = null, extra: Record<string, unknown> = {}) => {
	const catalog = {
		props: { language: "ru", supportedLanguages: ["ru", "en"] },
		ctx: { contentLanguage: "en", user: { type: "base" } },
		getContentItems: () => items,
		getCategories: () => [],
		getRootCategory: () => root,
		findArticle: () => undefined,
		customProviders: {
			iconProvider: { getIconByCode: async () => null },
			commentProvider: { getComments: async () => null, isAssigned: () => true },
		},
		getPathnameData: (item: Article) => ({ catalogName: "cat", itemLogicPath: item.logicPath }),
		...extra,
	};
	return { ...catalog, deref: catalog } as unknown as ContextualCatalog;
};

const titleErrors = async (items: Article[], root?: unknown) =>
	(await new Healthcheck({} as FileProvider, makeCatalog(items, root), EDITOR_URL).checkCatalog()).title.map(
		(e) => e.args.logicPath,
	);

test.each(["attachments", "links"])(
	"finishes checking %s when an article refresh queues a write between resource probes",
	async (kind) => {
		let startProbe: () => void;
		let finishProbe: () => void;
		const started = new Promise<void>((resolve) => {
			startProbe = resolve;
		});
		const probe = new Promise<boolean>((resolve) => {
			finishProbe = () => resolve(true);
		});
		const exists = jest
			.fn()
			.mockImplementationOnce(() => {
				startProbe();
				return probe;
			})
			.mockResolvedValue(true);
		const resources = [new Path("first.png"), new Path("second.png")];
		const content = {
			...parsed(kind === "links" ? { resources, linkResources: [] } : undefined),
			parsedContext: {
				getLinkManager: () => ({ resources: kind === "links" ? resources : [], linkResources: [] }),
				getResourceManager: () => ({ resources: kind === "attachments" ? resources : [], exists }),
				icons: [],
			},
		};
		const store = RwLock.store(content);
		const item = makeItem("cat/article", { title: "Article" }, { parsedContent: store });
		const check = new Healthcheck({} as FileProvider, makeCatalog([item]), EDITOR_URL).checkCatalog();

		await started;
		const refresh = store.write(() => content);
		finishProbe();

		const [errors] = await Promise.all([check, refresh]);
		expect(errors.images).toEqual([]);
		expect(errors.links).toEqual([]);
		expect(exists).toHaveBeenCalledTimes(2);
	},
	2000,
);

test.each(["attachments", "links"])(
	"keeps checking %s on the article it read when a refresh resets it between resource probes",
	async (kind) => {
		let startProbe: () => void;
		let finishProbe: () => void;
		const started = new Promise<void>((resolve) => {
			startProbe = resolve;
		});
		const probe = new Promise<boolean>((resolve) => {
			finishProbe = () => resolve(true);
		});
		const exists = jest
			.fn()
			.mockImplementationOnce(() => {
				startProbe();
				return probe;
			})
			.mockResolvedValue(true);
		const resources = [new Path("first.png"), new Path("second.png")];
		const content = {
			...parsed(kind === "links" ? { resources, linkResources: [] } : undefined),
			parsedContext: {
				getLinkManager: () => ({ resources: kind === "links" ? resources : [], linkResources: [] }),
				getResourceManager: () => ({ resources: kind === "attachments" ? resources : [], exists }),
				icons: [],
			},
		};
		const store = RwLock.store(content);
		const item = makeItem("cat/article", { title: "Article" }, { parsedContent: store });
		const check = new Healthcheck({} as FileProvider, makeCatalog([item]), EDITOR_URL).checkCatalog();

		await started;
		const reset = store.write(() => null);
		finishProbe();

		const [errors] = await Promise.all([check, reset]);
		expect(errors.images).toEqual([]);
		expect(errors.links).toEqual([]);
		expect(exists).toHaveBeenCalledTimes(2);
	},
	2000,
);

describe("Missing title rule", () => {
	test("a new article without a title is an error", async () => {
		expect(await titleErrors([makeItem("new-article")])).toEqual(["new-article"]);
	});

	test("an article shown by its file name is an error", async () => {
		expect(await titleErrors([makeItem("tarify", {}, { getTitle: () => "tarify" })])).toEqual(["tarify"]);
	});

	test("a title taken from the leading heading is not an error", async () => {
		// parsing moves the leading `# Тарифы` into props.title when the frontmatter has none
		expect(await titleErrors([makeItem("tarify", { title: "Тарифы" })])).toEqual([]);
	});

	test("an untranslated copy is not an error: it shows its original's title", async () => {
		const stub = makeItem("cat/en/tarify", { external: "Тарифы" }, { getContent: async () => "\n\n" });
		expect(await titleErrors([stub])).toEqual([]);
	});

	test("an empty copy is not an error even when its original takes the title from a heading", async () => {
		// the copy carries no `external` then: the original's title appears only once it is parsed
		const stub = makeItem("cat/en/tarify", {}, { getContent: async () => "\n\n" });
		expect(await titleErrors([stub])).toEqual([]);
	});

	test("a translated copy without a title of its own is not an error: it shows its original's title", async () => {
		const translated = makeItem("cat/en/tarify", {}, { getContent: async () => "Rates." });
		expect(await titleErrors([translated])).toEqual([]);
	});

	test("an article of the main language without a title is an error in a multilingual catalog", async () => {
		expect(await titleErrors([makeItem("cat/tarify")])).toEqual(["cat/tarify"]);
	});

	test("a number in the frontmatter is a title", async () => {
		expect(await titleErrors([makeItem("year", { title: 2024 })])).toEqual([]);
	});

	test("a language root and the catalog root are not errors", async () => {
		const root = makeItem("cat", {}, { type: ItemType.category });
		const languageRoot = makeItem("cat/en", {}, { type: ItemType.category, parent: root });
		expect(await titleErrors([root, languageRoot], root)).toEqual([]);
	});

	test("the error says what to do and is shown as text", async () => {
		const [error] = (
			await new Healthcheck({} as FileProvider, makeCatalog([makeItem("a")]), EDITOR_URL).checkCatalog()
		).title;
		expect(error.args.isText).toBe(true);
		expect(error.args.value.length).toBeGreaterThan(0);
	});
});

describe("check by a list of files", () => {
	test("only the listed articles are checked and every error carries the requested file path", async () => {
		const listed = makeItem("guide/listed");
		const other = makeItem("guide/other");
		const errors = await new Healthcheck({} as FileProvider, makeCatalog([listed, other]), EDITOR_URL).checkCatalog(
			[{ item: listed, filePath: "guide/listed.md" }],
		);
		expect(errors.title.map((e) => e.args.logicPath)).toEqual(["guide/listed"]);
		expect(errors.title[0].args.filePath).toBe("guide/listed.md");
	});

	test("a whole-catalog check sets no file path", async () => {
		const errors = await new Healthcheck(
			{} as FileProvider,
			makeCatalog([makeItem("a")]),
			EDITOR_URL,
		).checkCatalog();
		expect(errors.title[0].args.filePath).toBeUndefined();
	});

	test("a hidden article is checked in a list check, as it is published all the same", async () => {
		const hidden = makeItem("hidden", { hidden: true });
		const catalog = makeCatalog([hidden]);
		expect((await new Healthcheck({} as FileProvider, catalog, EDITOR_URL).checkCatalog()).title).toHaveLength(0);
		const listed = await new Healthcheck({} as FileProvider, catalog, EDITOR_URL).checkCatalog([
			{ item: hidden, filePath: "hidden.md" },
		]);
		expect(listed.title).toHaveLength(1);
	});

	test("an anchor in an article outside the list is parsed on demand, not reported as broken", async () => {
		const headingH = await new MarkdownParser().parse("## H\n");
		let targetParsed = false;
		const target = makeItem(
			"target",
			{ title: "Target" },
			{
				ref: { path: { value: "target.md" } },
				parsedContent: {
					read: async (fn: (content: unknown) => unknown) =>
						fn(targetParsed ? parsed(undefined, headingH.tree) : null),
				},
			},
		);
		const source = makeItem(
			"source",
			{ title: "Source" },
			{
				parsedContent: {
					read: async (fn: (content: unknown) => unknown) =>
						fn(
							parsed({
								resources: [new Path("target.md")],
								linkResources: [{ resource: new Path("target.md"), hash: "#h" }],
							}),
						),
				},
			},
		);
		const parse = jest.fn(async () => {
			targetParsed = true;
		});
		const errors = await new Healthcheck(
			{} as FileProvider,
			makeCatalog([source, target]),
			EDITOR_URL,
			parse,
		).checkCatalog([{ item: source, filePath: "source.md" }]);
		expect(parse).toHaveBeenCalledWith(target);
		expect(errors.links).toHaveLength(0);
	});
});

describe("list check limits catalog-wide results to the list", () => {
	const aliasDiagnostics = {
		aliases: { diagnostics: () => [{ kind: "self-alias", owner: "guide/other", path: "guide/other" }] },
		relativeLogicPath: (logicPath: string) => logicPath,
	};

	test("an empty list reports no alias errors of other articles", async () => {
		const catalog = makeCatalog([], null, aliasDiagnostics);
		expect((await new Healthcheck({} as FileProvider, catalog, EDITOR_URL).checkCatalog()).aliases).toHaveLength(1);
		expect((await new Healthcheck({} as FileProvider, catalog, EDITOR_URL).checkCatalog([])).aliases).toHaveLength(
			0,
		);
	});

	test("category refs are checked only for listed categories", async () => {
		const listed = makeItem(
			"cat/listed",
			{ title: "L", refs: { a: "missing" } },
			{ ref: { path: new Path("cat/listed/_index.md") } },
		);
		const other = makeItem(
			"cat/other",
			{ title: "O", refs: { a: "missing" } },
			{ ref: { path: new Path("cat/other/_index.md") } },
		);
		const catalog = makeCatalog([listed, other], null, { getCategories: () => [listed, other] });
		const fp = { exists: async () => false } as unknown as FileProvider;
		const errors = await new Healthcheck(fp, catalog, EDITOR_URL).checkCatalog([
			{ item: listed, filePath: "listed/_index.md" },
		]);
		expect(errors.links.map((e) => e.args.logicPath)).toEqual(["cat/listed"]);
	});

	test("an article that fails to parse on demand is tried once, not once per link", async () => {
		const target = makeItem(
			"target",
			{ title: "T" },
			{
				ref: { path: { value: "target.md" } },
				parsedContent: { read: async (fn: (content: unknown) => unknown) => fn(null) },
			},
		);
		const links = {
			resources: [new Path("target.md")],
			linkResources: [
				{ resource: new Path("target.md"), hash: "#a" },
				{ resource: new Path("target.md"), hash: "#b" },
			],
		};
		const source = makeItem(
			"source",
			{ title: "S" },
			{
				parsedContent: { read: async (fn: (content: unknown) => unknown) => fn(parsed(links)) },
			},
		);
		const parse = jest.fn(async () => undefined);
		await new Healthcheck({} as FileProvider, makeCatalog([source, target]), EDITOR_URL, parse).checkCatalog([
			{ item: source, filePath: "source.md" },
		]);
		expect(parse).toHaveBeenCalledTimes(1);
	});
});

test("Missing title is the last group of the error check", () => {
	expect(Object.values(CatalogErrorGroups).at(-1)?.type).toBe("title");
});
