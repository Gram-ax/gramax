import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { RwLock } from "@core/utils/rwlock";
import Healthcheck from "@ext/healthcheck/logic/Healthcheck";
import t from "@ext/localization/locale/translate";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";

test("all links processed", async () => {
	const item = {
		props: {},
		logicPath: "test",
		getTitle: () => "title",
		ref: { path: { value: "p" } },
		parsedContent: {
			read: async (fn: (content: unknown) => unknown) =>
				fn({
					parsedContext: {
						getLinkManager: () => ({
							linkResources: linksToCheck,
							resources: [new Path(`res.md`)],
						}),
						getResourceManager: () => ({
							resources: [],
							exists: () => true,
							getAbsolutePath: (path) => path,
						}),
						icons: [],
					},
				}),
		},
	} as Article;

	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [item],
			getCategories: () => [],
			getRootCategory: () => null,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: {
					getComments: async () => null,
					isAssigned: () => true,
				},
			},
			getPathnameData: (item) => ({ catalogName: "title", itemLogicPath: item.logicPath }),
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	const linksToCheck = Array.from({ length: 7 }, (_, i) => ({
		resource: new Path(`res.md`),
		hash: `#h${i}`,
	}));

	const checkResult = await healthcheck.checkCatalog();

	expect(checkResult.links.length).toBe(7);
});

test("alias diagnostics surface as catalog errors with catalog-relative paths", async () => {
	// The searcher's AliasIndex reports diagnostics with root-prefixed logic paths;
	// healthcheck must display them relative to the catalog and point at the owner
	// (for duplicates — at the loser, the item whose claim was ignored).
	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [],
			getCategories: () => [],
			getRootCategory: () => null,
			findArticle: () => undefined,
			deref: {
				aliases: {
					diagnostics: () => [
						{ kind: "self-alias", owner: "cat/guide", path: "cat/guide" },
						{ kind: "duplicate", path: "cat/legacy", winner: "cat/a", loser: "cat/b" },
					],
				},
				relativeLogicPath: (logicPath: string) => logicPath.replace(/^cat\//, ""),
			},
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	const checkResult = await healthcheck.checkCatalog();

	expect(checkResult.aliases.length).toBe(2);
	// The value column carries the bare alias, like every sibling check group (#915);
	// the reason travels separately in `hint` and names the article that wins the alias.
	expect(checkResult.aliases[0].args.value).toBe("guide");
	expect(checkResult.aliases[0].args.isText).toBeUndefined();
	expect(checkResult.aliases[0].args.logicPath).toBe("cat/guide");
	expect(checkResult.aliases[1].args.value).toBe("legacy");
	// Language-agnostic: whatever the locale, the winner's catalog-relative path is interpolated in.
	expect(checkResult.aliases[1].args.hint).not.toContain("{{winner}}");
	expect(checkResult.aliases[1].args.hint).toMatch(/\ba\b/);
	expect(checkResult.aliases[1].args.logicPath).toBe("cat/b");
});

test("a link whose relative path escapes the catalog root is reported, not thrown (#813)", async () => {
	// A link like `../../342/_index.md` resolves outside the catalog root; the
	// FileProvider rejects the existence probe with WouldEscape. Healthcheck must
	// treat such a reference as broken and keep scanning instead of aborting.
	const escaping = new Path("../../342/_index.md");
	const item = {
		props: {},
		logicPath: "test",
		getTitle: () => "title",
		ref: { path: { value: "p" } },
		parsedContent: {
			read: async (fn: (content: unknown) => unknown) =>
				fn({
					parsedContext: {
						getLinkManager: () => ({
							linkResources: [],
							resources: [escaping],
						}),
						getResourceManager: () => ({
							resources: [],
							exists: () => {
								throw new Error(
									"WouldEscape: The provided path '../../342/_index.md' would escape its root '/root'",
								);
							},
							getAbsolutePath: (path: Path) => path,
						}),
						icons: [],
					},
				}),
		},
	} as unknown as Article;

	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [item],
			getCategories: () => [],
			getRootCategory: () => null,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: { getComments: async () => null, isAssigned: () => true },
			},
			getPathnameData: (item: Article) => ({ catalogName: "title", itemLogicPath: item.logicPath }),
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	const checkResult = await healthcheck.checkCatalog();

	expect(checkResult.links.length).toBe(1);
	expect(checkResult.links[0].args.value).toContain("342/_index.md");
});

describe("checks contributed by features", () => {
	const scenarioTree = {
		type: "doc",
		content: [
			{
				type: "scenario",
				content: [
					{
						type: "step",
						attrs: { id: "a", title: "Старт", choices: [{ text: "Мимо", to: "" }] },
						content: [{ type: "paragraph" }],
					},
					{
						type: "step",
						attrs: { id: "b", title: "Забытый", choices: [] },
						content: [{ type: "paragraph" }],
					},
				],
			},
		],
	};

	const checkArticle = async (links: { resource: Path; hash?: string }[]) => {
		const item = {
			props: { title: "title" },
			logicPath: "test",
			getTitle: () => "title",
			ref: { path: { value: "res.md" } },
			parsedContent: {
				read: async (fn: (content: unknown) => unknown) =>
					fn({
						parsedContext: {
							getLinkManager: () => ({
								linkResources: links,
								resources: links.length ? [new Path("res.md")] : [],
							}),
							getResourceManager: () => ({
								resources: [],
								exists: () => true,
								getAbsolutePath: (path: Path) => path,
							}),
							icons: [],
						},
						tree: scenarioTree,
						tocItems: [],
					}),
			},
		} as unknown as Article;

		const healthcheck = new Healthcheck(
			{} as FileProvider,
			{
				props: {},
				ctx: { contentLanguage: "en", user: { type: "base" } },
				getContentItems: () => [item],
				getCategories: () => [],
				customProviders: {
					iconProvider: { getIconByCode: async () => null },
					commentProvider: { getComments: async () => null, isAssigned: () => true },
				},
				getPathnameData: (current: Article) => ({ catalogName: "title", itemLogicPath: current.logicPath }),
			} as unknown as ContextualCatalog,
			"https://app.gram.ax",
		);
		return healthcheck.checkCatalog();
	};

	test("scenario errors of an article come in their own group, each with what is wrong", async () => {
		const result = await checkArticle([]);
		expect(result.scenarios.map(({ args }) => [args.value, args.hint])).toEqual([
			["Старт → Мимо", t("editor.scenario.errors.choice-without-target")],
			["Забытый", t("editor.scenario.errors.unreachable-step")],
		]);
		expect(result.links).toEqual([]);
	});

	test("a link to a step of an article is not broken, a link to a missing anchor is", async () => {
		const result = await checkArticle([
			{ resource: new Path("res.md"), hash: "#a" },
			{ resource: new Path("res.md"), hash: "#zzz" },
		]);
		expect(result.links.map(({ args }) => args.value)).toEqual(["res.md#zzz"]);
	});
});

const TABBED_ARTICLE = [
	"<tabs>",
	"",
	'<tab name="First">',
	"",
	"## First heading",
	"",
	"</tab>",
	"",
	'<tab name="Second">',
	"",
	"## Second heading",
	"",
	"</tab>",
	"",
	"</tabs>",
	"",
].join("\n");

const checkAnchorLink = async (hash: string) => {
	const parsed = await new MarkdownParser().parse(TABBED_ARTICLE);
	const resourceManager = { resources: [], exists: () => true, getAbsolutePath: (path: Path) => path };
	const target = {
		props: {},
		logicPath: "target",
		getTitle: () => "target",
		ref: { path: { value: "target.md" } },
		parsedContent: {
			read: async (fn: (content: unknown) => unknown) =>
				fn({
					...parsed,
					parsedContext: {
						getLinkManager: () => ({ linkResources: [], resources: [] }),
						getResourceManager: () => resourceManager,
						icons: [],
					},
				}),
		},
	} as unknown as Article;
	const source = {
		props: {},
		logicPath: "source",
		getTitle: () => "source",
		ref: { path: { value: "source.md" } },
		parsedContent: {
			read: async (fn: (content: unknown) => unknown) =>
				fn({
					parsedContext: {
						getLinkManager: () => ({
							linkResources: [{ resource: new Path("target.md"), hash }],
							resources: [new Path("target.md")],
						}),
						getResourceManager: () => resourceManager,
						icons: [],
					},
				}),
		},
	} as unknown as Article;

	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [source, target],
			getCategories: () => [],
			getRootCategory: () => null,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: { getComments: async () => null, isAssigned: () => true },
			},
			getPathnameData: (item: Article) => ({ catalogName: "title", itemLogicPath: item.logicPath }),
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	return (await healthcheck.checkCatalog()).links;
};

describe("an anchor link into a tabbed article", () => {
	test("a heading in the second tab is a valid link target", async () => {
		expect(await checkAnchorLink("#second-heading")).toHaveLength(0);
	});

	test("a missing heading is reported", async () => {
		const links = await checkAnchorLink("#missing");

		expect(links).toHaveLength(1);
		expect(links[0].args.value).toContain("#missing");
	});
});

test("every missing resource of an article is reported, whatever its extension (#1071)", async () => {
	const missing = [
		"pic.png",
		"pic.webp",
		"PIC.WEBP",
		"pic.avif",
		"pic.heic",
		"scheme.mermaid",
		"doc.pdf",
		"clip.mp4",
		"api.json",
		"unavailable",
	].map((name) => new Path(name));
	const existing = new Set(["./LICENSE", "section/_index.md"]);
	const item = {
		props: {},
		logicPath: "test",
		getTitle: () => "title",
		ref: { path: { value: "p" } },
		parsedContent: {
			read: async (fn: (content: unknown) => unknown) =>
				fn({
					parsedContext: {
						getLinkManager: () => ({ linkResources: [], resources: [new Path("./section")] }),
						getResourceManager: () => ({
							resources: [...missing, new Path("./LICENSE")],
							exists: (path: Path) => existing.has(path.value),
							getAbsolutePath: (path) => path,
						}),
						icons: [],
					},
					tree: null,
				}),
		},
	} as Article;

	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [item],
			getCategories: () => [],
			getRootCategory: () => null,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: {
					getComments: async () => null,
					isAssigned: () => true,
				},
			},
			getPathnameData: (item) => ({ catalogName: "title", itemLogicPath: item.logicPath }),
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	const { images, diagrams, links } = await healthcheck.checkCatalog();
	const values = (errors: typeof images) => errors.map((error) => error.args.value);

	expect(values(images)).toEqual(["pic.png", "pic.webp", "PIC.WEBP", "pic.avif", "pic.heic"]);
	expect(values(diagrams)).toEqual(["scheme.mermaid"]);
	expect(values(links)).toEqual(["doc.pdf", "clip.mp4", "api.json", "unavailable"]);
});

describe("concurrent parsedContent write during healthcheck (#1110)", () => {
	const withDeadlockGuard = async <T>(promise: Promise<T>, label: string): Promise<T> => {
		let timer: ReturnType<typeof setTimeout>;
		const timeout = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error(`${label} deadlocked`)), 500);
		});
		try {
			return await Promise.race([promise, timeout]);
		} finally {
			clearTimeout(timer);
		}
	};

	const makeDeferred = <T = void>() => {
		let resolve!: (value: T | PromiseLike<T>) => void;
		const promise = new Promise<T>((res) => {
			resolve = res;
		});
		return { promise, resolve };
	};

	const makeCatalog = (items: Article[]) =>
		({
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => items,
			getCategories: () => [],
			getRootCategory: () => null,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: { getComments: async () => null, isAssigned: () => true },
			},
			getPathnameData: (item: Article) => ({ catalogName: "title", itemLogicPath: item.logicPath }),
			deref: {
				getContentItems: () => items,
			},
		}) as unknown as ContextualCatalog;

	test("attachments check does not deadlock when a write to parsedContent queues mid-check", async () => {
		const firstProbeStarted = makeDeferred();
		const releaseFirstProbe = makeDeferred();
		let probes = 0;

		const parsedContent = RwLock.store({
			parsedContext: {
				getLinkManager: () => ({ linkResources: [], resources: [] }),
				getResourceManager: () => ({
					resources: [new Path("first.png"), new Path("second.png")],
					exists: async (path: Path) => {
						probes++;
						if (path.value === "first.png") {
							firstProbeStarted.resolve();
							await releaseFirstProbe.promise;
						}
						return true;
					},
					getAbsolutePath: (path: Path) => path,
				}),
				icons: [],
			},
			tree: null,
		} as unknown as Content);

		const item = {
			props: { title: "Title" },
			logicPath: "article",
			getTitle: () => "Title",
			ref: { path: { value: "article.md" } },
			parsedContent,
		} as unknown as Article;

		const healthcheck = new Healthcheck({} as FileProvider, makeCatalog([item]), "https://app.gram.ax");
		const checkPromise = healthcheck.checkCatalog();

		await firstProbeStarted.promise;

		let writeDone = false;
		const writePromise = parsedContent.write((prev) => {
			writeDone = true;
			return prev;
		});

		releaseFirstProbe.resolve();

		const [errors] = await withDeadlockGuard(
			Promise.all([checkPromise, writePromise]),
			"attachments healthcheck and queued refresh",
		);

		expect(writeDone).toBe(true);
		expect(probes).toBe(2);
		expect(errors.images).toHaveLength(0);
	});

	test("links check does not deadlock when a write to parsedContent queues mid-check", async () => {
		const firstProbeStarted = makeDeferred();
		const releaseFirstProbe = makeDeferred();
		let probes = 0;

		const parsedContent = RwLock.store({
			parsedContext: {
				getLinkManager: () => ({
					linkResources: [],
					resources: [new Path("first.md"), new Path("second.md")],
				}),
				getResourceManager: () => ({
					resources: [],
					exists: async (path: Path) => {
						probes++;
						if (path.value === "first.md") {
							firstProbeStarted.resolve();
							await releaseFirstProbe.promise;
						}
						return true;
					},
					getAbsolutePath: (path: Path) => path,
				}),
				icons: [],
			},
			tree: null,
		} as unknown as Content);

		const item = {
			props: { title: "Title" },
			logicPath: "article",
			getTitle: () => "Title",
			ref: { path: { value: "article.md" } },
			parsedContent,
		} as unknown as Article;

		const healthcheck = new Healthcheck({} as FileProvider, makeCatalog([item]), "https://app.gram.ax");
		const checkPromise = healthcheck.checkCatalog();

		await firstProbeStarted.promise;

		let writeDone = false;
		const writePromise = parsedContent.write((prev) => {
			writeDone = true;
			return prev;
		});

		releaseFirstProbe.resolve();

		const [errors] = await withDeadlockGuard(
			Promise.all([checkPromise, writePromise]),
			"links healthcheck and queued refresh",
		);

		expect(writeDone).toBe(true);
		expect(probes).toBe(2);
		expect(errors.links).toHaveLength(0);
	});

	test("self-anchor link check does not deadlock when a write to parsedContent queues mid-check", async () => {
		const parsed = await new MarkdownParser().parse("## Section\n");
		const firstProbeStarted = makeDeferred();
		const releaseFirstProbe = makeDeferred();

		const parsedContent = RwLock.store({
			...parsed,
			parsedContext: {
				getLinkManager: () => ({
					linkResources: [{ resource: new Path("self.md"), hash: "#section" }],
					resources: [new Path("self.md")],
				}),
				getResourceManager: () => ({
					resources: [],
					exists: async () => {
						firstProbeStarted.resolve();
						await releaseFirstProbe.promise;
						return true;
					},
					getAbsolutePath: (path: Path) => path,
				}),
				icons: [],
			},
		} as unknown as Content);

		const item = {
			props: { title: "Self" },
			logicPath: "self",
			getTitle: () => "Self",
			ref: { path: { value: "self.md" } },
			parsedContent,
		} as unknown as Article;

		const healthcheck = new Healthcheck({} as FileProvider, makeCatalog([item]), "https://app.gram.ax");
		const checkPromise = healthcheck.checkCatalog();

		await firstProbeStarted.promise;

		let writeDone = false;
		const writePromise = parsedContent.write((prev) => {
			writeDone = true;
			return prev;
		});

		releaseFirstProbe.resolve();

		const [errors] = await withDeadlockGuard(
			Promise.all([checkPromise, writePromise]),
			"self-anchor healthcheck and queued refresh",
		);

		expect(writeDone).toBe(true);
		expect(errors.links).toHaveLength(0);
	});

	test("cross-article anchor check releases source lock before parsing target article", async () => {
		const targetParsed = await new MarkdownParser().parse("## Target heading\n");
		const firstProbeStarted = makeDeferred();
		const releaseFirstProbe = makeDeferred();

		const targetContent = RwLock.store<Content>(null);
		const target = {
			props: { title: "Target" },
			logicPath: "target",
			getTitle: () => "Target",
			ref: { path: { value: "target.md" } },
			parsedContent: targetContent,
		} as unknown as Article;

		const sourceContent = RwLock.store({
			parsedContext: {
				getLinkManager: () => ({
					linkResources: [{ resource: new Path("target.md"), hash: "#target-heading" }],
					resources: [new Path("target.md")],
				}),
				getResourceManager: () => ({
					resources: [],
					exists: async () => {
						firstProbeStarted.resolve();
						await releaseFirstProbe.promise;
						return true;
					},
					getAbsolutePath: (path: Path) => path,
				}),
				icons: [],
			},
			tree: null,
		} as unknown as Content);

		const source = {
			props: { title: "Source" },
			logicPath: "source",
			getTitle: () => "Source",
			ref: { path: { value: "source.md" } },
			parsedContent: sourceContent,
		} as unknown as Article;

		let writeDone = false;
		const parse = async (article: Article) => {
			// Reading the source article while parsing the target would deadlock if source's read lock were still held.
			await sourceContent.read((content) => content);
			await article.parsedContent.write(
				() =>
					({
						...targetParsed,
						parsedContext: {
							getLinkManager: () => ({ linkResources: [], resources: [] }),
							getResourceManager: () => ({
								resources: [],
								exists: async () => true,
								getAbsolutePath: (path: Path) => path,
							}),
							icons: [],
						},
					}) as unknown as Content,
			);
		};

		const healthcheck = new Healthcheck(
			{} as FileProvider,
			makeCatalog([source, target]),
			"https://app.gram.ax",
			parse,
		);
		const checkPromise = healthcheck.checkCatalog([{ item: source, filePath: "source.md" }]);

		await firstProbeStarted.promise;

		const writePromise = sourceContent.write((prev) => {
			writeDone = true;
			return prev;
		});

		releaseFirstProbe.resolve();

		const [errors] = await withDeadlockGuard(
			Promise.all([checkPromise, writePromise]),
			"cross-article anchor healthcheck and queued refresh",
		);

		expect(writeDone).toBe(true);
		expect(errors.links).toHaveLength(0);
	});
});
