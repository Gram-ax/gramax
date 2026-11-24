import Path from "@core/FileProvider/Path/Path";
import { runGetNavigation } from "../tools/getNavigation";
import { runSearchCatalogs } from "../tools/searchCatalogs";
import { CatalogItemLookup } from "./catalogPaths";

describe("CatalogItemLookup", () => {
	test("normalizePath trims, strips leading slashes and normalizes separators", () => {
		expect(CatalogItemLookup.normalizePath("  /docs\\section\\a.md  ")).toBe("docs/section/a.md");
		expect(CatalogItemLookup.normalizePath("")).toBe("");
		expect(CatalogItemLookup.normalizePath("///\\\\")).toBe("");
		expect(CatalogItemLookup.normalizePath("docs//section///a.md")).toBe("docs//section///a.md");
	});

	test("constructor normalizes catalogName and gramax itemPath", () => {
		const lookup = new CatalogItemLookup(" /docs ", " \\section\\a.md ", "Title");
		expect(lookup.catalogName).toBe("docs");
		expect(lookup.itemPath).toBe("section/a.md");
		expect(lookup.title).toBe("Title");
		expect(lookup.asPath()).toEqual(new Path("docs/section/a.md"));
	});

	test("fromCatalogItem maps the catalog root to an empty item path", () => {
		const catalog = {
			name: "docs",
			getRootCategoryRef: () => ({ path: new Path("docs/doc-root.yml") }),
			getRepositoryRelativePath: () => new Path("doc-root.yml"),
		} as never;
		const rootCategory = {
			ref: { path: new Path("docs/doc-root.yml") },
			getTitle: () => "Docs",
		} as never;

		expect(CatalogItemLookup.fromCatalogItem(catalog, rootCategory).asAgentJSON()).toEqual({
			catalogName: "docs",
			itemPath: "",
			title: "Docs",
		});
	});

	test("fromCatalogItem + asAgentJSON maps article and category paths", () => {
		const articleCatalog = {
			name: "docs",
			getRootCategoryRef: () => ({ path: new Path("docs/doc-root.yml") }),
			getRepositoryRelativePath: () => new Path("section/a.md"),
		} as never;
		const article = {
			ref: { path: new Path("docs/section/a.md") },
			getTitle: () => "Article A",
		} as never;

		expect(CatalogItemLookup.fromCatalogItem(articleCatalog, article).asAgentJSON()).toEqual({
			catalogName: "docs",
			itemPath: "section/a",
			title: "Article A",
		});

		const categoryCatalog = {
			name: "docs",
			getRootCategoryRef: () => ({ path: new Path("docs/doc-root.yml") }),
			getRepositoryRelativePath: () => new Path("guides/_index.md"),
		} as never;
		const category = {
			ref: { path: new Path("docs/guides/_index.md") },
			getTitle: () => "Guides",
		} as never;

		expect(CatalogItemLookup.fromCatalogItem(categoryCatalog, category).asAgentJSON()).toEqual({
			catalogName: "docs",
			itemPath: "guides/",
			title: "Guides",
		});
	});

	test("findItem resolves agent and gramax paths to the same item", () => {
		const findItemByItemPath = jest.fn((path: Path) => {
			if (path.value === "docs/guides/setup.md") return { ref: { path } } as never;
			if (path.value === "docs/guides/_index.md") return { ref: { path } } as never;
			return null;
		});
		const catalog = {
			name: "docs",
			findItemByItemPath,
			getItemRefPath: (p: Path) => new Path("docs").join(p),
		} as never;

		expect(CatalogItemLookup.findItem(catalog, "guides/setup")).toEqual({
			ref: { path: new Path("docs/guides/setup.md") },
		});
		expect(CatalogItemLookup.findItem(catalog, "guides/setup.md")).toEqual({
			ref: { path: new Path("docs/guides/setup.md") },
		});
		expect(findItemByItemPath).toHaveBeenCalledWith(new Path("docs/guides/setup.md"));

		expect(CatalogItemLookup.findItem(catalog, "guides/")).toEqual({
			ref: { path: new Path("docs/guides/_index.md") },
		});
		expect(CatalogItemLookup.findItem(catalog, "guides/_index.md")).toEqual({
			ref: { path: new Path("docs/guides/_index.md") },
		});
		expect(findItemByItemPath).toHaveBeenCalledWith(new Path("docs/guides/_index.md"));
	});

	test("findItem looks in the catalog folder, not in a folder named after the catalog", () => {
		const findItemByItemPath = jest.fn(() => null);
		const catalog = {
			name: "shared-kit",
			findItemByItemPath,
			getItemRefPath: (p: Path) => new Path(".workspace/tools").join(p),
		} as never;

		CatalogItemLookup.findItem(catalog, "fragments/a");

		expect(findItemByItemPath).toHaveBeenCalledWith(new Path(".workspace/tools/fragments/a.md"));
	});

	test("parseItemPath splits parent, fileName and type", () => {
		expect(CatalogItemLookup.parseItemPath("guides/setup")).toEqual({
			isCategory: false,
			fileName: "setup",
			parentAgentItemPath: "guides/",
		});
		expect(CatalogItemLookup.parseItemPath("guides/setup/")).toEqual({
			isCategory: true,
			fileName: "setup",
			parentAgentItemPath: "guides/",
		});
		expect(CatalogItemLookup.parseItemPath("setup")).toEqual({
			isCategory: false,
			fileName: "setup",
			parentAgentItemPath: "",
		});
	});

	test("parseItemPath maps .md and _index.md to agent paths", () => {
		expect(CatalogItemLookup.parseItemPath("guides/setup.md")).toEqual({
			isCategory: false,
			fileName: "setup",
			parentAgentItemPath: "guides/",
		});
		expect(CatalogItemLookup.parseItemPath("guides/setup/_index.md")).toEqual({
			isCategory: true,
			fileName: "setup",
			parentAgentItemPath: "guides/",
		});
	});

	test("parseItemPath rejects empty path", () => {
		expect(() => CatalogItemLookup.parseItemPath("")).toThrow("itemPath must not be empty");
		expect(() => CatalogItemLookup.parseItemPath("///")).toThrow("itemPath must not be empty");
	});

	test("resolve returns skill article and virtual lookup", async () => {
		const skillArticle = {
			getTitle: () => "writing-mr",
		};
		const findItemByItemPath = jest.fn();
		const catalog = {
			findItemByItemPath,
			customProviders: {
				agentResourcesProvider: {
					getSkillArticleByItemPath: jest.fn().mockResolvedValue(skillArticle),
				},
			},
		} as never;

		const resolved = await CatalogItemLookup.resolve(catalog, "docs", "@skills/writing-mr");

		expect(resolved?.item).toBe(skillArticle);
		expect(resolved?.lookup).toMatchObject({
			catalogName: "docs",
			itemPath: "@skills/writing-mr",
			title: "writing-mr",
		});
		expect(resolved?.lookup.asAgentJSON()).toEqual({
			catalogName: "docs",
			itemPath: "@skills/writing-mr",
			title: "writing-mr",
		});
		expect(findItemByItemPath).not.toHaveBeenCalled();
	});

	test("assertResolvedUnderPath accepts paths under base", () => {
		const base = new Path("docs/guides");
		expect(() => CatalogItemLookup.assertResolvedUnderPath(base, new Path("docs/guides/setup.md"))).not.toThrow();
		expect(() => CatalogItemLookup.assertResolvedUnderPath(base, base)).not.toThrow();
		expect(() => CatalogItemLookup.assertResolvedUnderPath(base, new Path("docs/other/x.md"))).toThrow(
			"Path resolves outside base path",
		);
	});
});

const createUser = (readableCatalogs: string[]) => ({
	type: "enterprise",
	isLogged: false,
	workspacePermission: { someEnough: () => false },
	catalogPermission: { enough: (catalogName: string) => readableCatalogs.includes(catalogName) },
});

const catalog = { name: "private-docs", perms: { enough: () => false } };

const createApp = () =>
	({
		wm: {
			current: () => ({
				getCatalog: async (name: string) => (name === catalog.name ? catalog : undefined),
				getFileProvider: () => ({}),
			}),
		},
	}) as never;

describe("CatalogItemLookup.getReadableCatalog", () => {
	it("hides a catalog the user cannot read", async () => {
		const ctx = { user: createUser([]) } as never;

		expect(await CatalogItemLookup.getReadableCatalog(createApp(), ctx, "private-docs")).toBeNull();
	});

	it("returns a catalog the user can read", async () => {
		const ctx = { user: createUser(["private-docs"]) } as never;

		expect(await CatalogItemLookup.getReadableCatalog(createApp(), ctx, "private-docs")).toBe(catalog);
	});

	it("returns null for an unknown catalog", async () => {
		const ctx = { user: createUser(["private-docs"]) } as never;

		expect(await CatalogItemLookup.getReadableCatalog(createApp(), ctx, "missing")).toBeNull();
	});
});

describe("runGetNavigation", () => {
	it("does not list the navigation of an unreadable catalog", async () => {
		const ctx = { user: createUser([]) } as never;
		const result = await runGetNavigation({
			app: createApp(),
			ctx,
			input: { catalogName: "private-docs" },
		} as never);

		expect(result).toEqual({ ok: false, error: "Catalog not found", data: undefined });
	});
});

describe("runSearchCatalogs", () => {
	it("does not scan an unreadable catalog with a regex", async () => {
		const ctx = { user: createUser([]) } as never;
		const result = await runSearchCatalogs({
			app: createApp(),
			ctx,
			input: { query: "secret", catalogName: "private-docs", regex: true },
		} as never);

		expect(result).toEqual({ ok: false, error: "Failed to search catalogs: Catalog not found", data: undefined });
	});
});

describe("portal agent visibility", () => {
	const item = (path: string, parent?: { props: { hidden?: boolean } }, props: { hidden?: boolean } = {}) => ({
		ref: { path: new Path(path) },
		getTitle: () => path,
		parent,
		props,
	});
	const root = item("docs/_index.md");
	const hidden = item("docs/hidden/_index.md", root, { hidden: true });
	const child = item("docs/hidden/child/_index.md", hidden);
	const deep = item("docs/hidden/child/deep.md", child);
	const visible = item("docs/visible.md", root);
	const readableCatalog = {
		name: "docs",
		props: {},
		getContentItems: () => [deep, visible],
		getItemRefPath: (path: Path) => new Path("docs").join(path),
		findItemByItemPath: (path: Path) => [deep, visible].find((entry) => entry.ref.path.compare(path)),
		getRootCategoryRef: () => root.ref,
		getRepositoryRelativePath: (ref: { path: Path }) => new Path("docs").subDirectory(ref.path),
	};
	const ctx = { user: createUser(["docs"]) } as never;

	test("catalog scan reads matches only outside hidden sections", async () => {
		const read = jest.fn().mockResolvedValue("marker");
		const result = await runSearchCatalogs({
			app: {
				wm: {
					current: () => ({
						getCatalog: async () => readableCatalog,
						getFileProvider: () => ({ read }),
					}),
				},
			},
			ctx,
			input: { query: "marker", catalogName: "docs", regex: true },
		} as never);

		expect(result).toMatchObject({ ok: true, data: { hits: [{ itemPath: "visible" }] } });
		expect(read.mock.calls).toEqual([[visible.ref.path]]);
	});

	test("direct lookup rejects articles under a hidden ancestor", async () => {
		expect(await CatalogItemLookup.resolveReadable(ctx, readableCatalog as never, "docs", "visible")).toMatchObject(
			{
				item: visible,
			},
		);
		expect(
			await CatalogItemLookup.resolveReadable(ctx, readableCatalog as never, "docs", "hidden/child/deep"),
		).toBeNull();
	});
});
