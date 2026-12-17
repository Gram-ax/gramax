import * as env from "@app/resolveModule/env";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { FileMark } from "@core/FileStructue/backend/FileStructureBackend";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import ScopedCatalogsResolver from "@ext/git/core/ScopedCatalogs/events/ScopedCatalogsResolver";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import { Workspace, type WorkspaceEvents } from "@ext/workspace/Workspace";
import { ContentCache, DependencyCheck } from "./ContentCache";
import { articleDependency, type Dependency, fileDependency } from "./Dependency";
import { snapshotOf, workspaceDependencies } from "./WorkspaceFingerprints";

const article = (path: string) => ({ ref: { path: new Path(path) } }) as unknown as Article;

const inTree = article("docs/main.md");
const fragment = article("docs/.gramax/fragments/f.md");

const catalog = {
	name: "docs",
	findItemByItemPath: (path: Path) => (path.value === inTree.ref.path.value ? inTree : null),
	customProviders: {
		fragmentProvider: { getArticle: () => undefined, getArticleList: async () => [fragment] },
		templateProvider: { findArticleByPath: () => undefined },
	},
	articleScopes: {
		names: () => ["workspace"],
		get: () => ({ resolve: () => Promise.reject(new Error("the scope source is unavailable")) }),
	},
};

const workspace = (readAsBinary: (path: Path) => Promise<Buffer | undefined>) =>
	({
		getBaseCatalogByPath: (path: Path) =>
			path.value.startsWith("docs/") ? { upgrade: async () => catalog } : undefined,
		getContextlessCatalog: async (name: string) => (name === "docs" ? catalog : undefined),
		getAllCatalogs: () => new Map(),
		getFileProvider: () => ({ readAsBinary }),
	}) as unknown as Workspace;

describe("A snapshot of the workspace", () => {
	const snapshot = snapshotOf(
		workspace(async (path) => (path.value === "docs/t.yaml" ? Buffer.from("t") : undefined)),
	);

	test("finds an article of the tree and a fragment beside it", async () => {
		expect(await snapshot.article(new Path("docs/main.md"))).toBe(inTree);
		expect(await snapshot.article(new Path("docs/.gramax/fragments/f.md"))).toBe(fragment);
	});

	test("tells an article missing from a loaded catalog from one it can't look for", async () => {
		expect(await snapshot.article(new Path("docs/nowhere.md"))).toBeNull();
		expect(await snapshot.article(new Path("other/main.md"))).toBeUndefined();
	});

	test("tells a missing file from one that failed to read", async () => {
		const failing = snapshotOf(
			workspace(async () => {
				throw new Error("I/O error");
			}),
		);

		expect(await snapshot.file(new Path("docs/t.yaml"))).toEqual(Buffer.from("t"));
		expect(await snapshot.file(new Path("docs/gone.yaml"))).toBeNull();
		expect(await failing.file(new Path("docs/t.yaml"))).toBeUndefined();
	});
});

describe("Fingerprints taken from the workspace", () => {
	const fingerprintOf = workspaceDependencies(snapshotOf(workspace(async () => undefined)));

	test("can't be taken for a fragment looked up while its scope is unavailable", async () => {
		expect(await fingerprintOf({ kind: "fragment", key: "docs\n\nmissing", fingerprint: null })).toBeUndefined();
	});

	test("can't be taken in a catalog that is not loaded", async () => {
		expect(await fingerprintOf({ kind: "article", key: "other/nowhere.md", fingerprint: null })).toBeUndefined();
		expect(await fingerprintOf({ kind: "catalog-settings", key: "other", fingerprint: "x" })).toBeUndefined();
		expect(
			await fingerprintOf({ kind: "prop", key: "other/main.md\nvariables", fingerprint: "x" }),
		).toBeUndefined();
	});
});

describe("A file a dependency recorded", () => {
	beforeAll(() => XxHash.init());

	const tables = new Path("docs/t.yaml");
	const withMark = (mark: FileMark | null | undefined, read: jest.Mock) =>
		workspaceDependencies({
			article: async () => undefined,
			catalog: async () => undefined,
			file: read,
			fileMark: async () => mark,
		});

	test("is not read while the scan's listing saw it with the recorded signature", async () => {
		const read = jest.fn(async () => "t");
		const recorded = { ...fileDependency(tables, "t"), signature: "c1" };

		expect(await withMark({ signature: "c1" }, read)(recorded)).toEqual(recorded);
		expect(read).not.toHaveBeenCalled();
	});

	test("is missing, without a read, when the listing saw no file there", async () => {
		const read = jest.fn(async () => "t");

		expect(await withMark(null, read)(fileDependency(tables, "t"))).toEqual(fileDependency(tables, null));
		expect(read).not.toHaveBeenCalled();
	});

	test("is read under a new signature and takes it", async () => {
		const read = jest.fn(async () => "t");
		const recorded = { ...fileDependency(tables, "t"), signature: "c1" };

		expect(await withMark({ signature: "c2" }, read)(recorded)).toEqual({ ...recorded, signature: "c2" });
		expect(read).toHaveBeenCalledTimes(1);
	});
});

describe("Template source fingerprints", () => {
	let resolved: { article: Article; owner: ReadonlyCatalog } | null;
	let unavailable: boolean;
	const lookedUpIn = {
		name: "docs",
		customProviders: { templateProvider: { getArticle: () => undefined } },
		articleScopes: {
			names: () => ["workspace"],
			get: () => ({
				resolve: async () => {
					if (unavailable) throw new Error("Template source is unavailable");
					return resolved;
				},
			}),
		},
	} as unknown as ReadonlyCatalog;
	const dependency = {
		kind: "template",
		key: "docs\nshared",
		fingerprint: "tools\ntools/templates/shared.md",
	} as Dependency;
	const fingerprintOf = workspaceDependencies({
		article: async () => null,
		catalog: async (name) => (name === "docs" ? lookedUpIn : undefined),
		file: async () => null,
	});

	beforeEach(() => {
		unavailable = false;
		resolved = { article: article("tools/templates/shared.md"), owner: { name: "tools" } as ReadonlyCatalog };
	});

	test("rejects an equal-text template replacement owned by another catalog", async () => {
		const cache = new ContentCache<string>();
		cache.put("consumer", "equal expanded text", { list: [dependency], complete: true });
		expect(await cache.take("consumer", new DependencyCheck(fingerprintOf))).toBe("equal expanded text");
		resolved = { article: article("other/templates/shared.md"), owner: { name: "other" } as ReadonlyCatalog };
		expect(await cache.take("consumer", new DependencyCheck(fingerprintOf))).toBeUndefined();
	});

	test("distinguishes a missing template from an unavailable source", async () => {
		resolved = null;
		expect((await fingerprintOf(dependency))?.fingerprint).toBeNull();
		unavailable = true;
		expect(await fingerprintOf(dependency)).toBeUndefined();
	});
});

describe("Published source fingerprints", () => {
	const entriesKey = "_entries";
	const eventsKey = "_events";
	const reference = "refs/remotes/origin/master";
	const basePath = new Path(".workspace/tools");
	const scopedPath = GitTreeFileProvider.scoped(basePath, { reference });
	const publishedPath = scopedPath.join(new Path("fragments/shared.md"));
	let content: string;
	let unavailable: boolean;
	let owner: ReadonlyCatalog;
	let source: Article;
	let publishedWorkspace: Workspace;

	beforeAll(() => XxHash.init());
	beforeEach(() => {
		content = "Published baseline";
		unavailable = false;
		source = {
			ref: { path: publishedPath },
			props: { title: "Shared" },
			getContent: async () => content,
			diskSignatureOf: () => undefined,
		} as unknown as Article;
		owner = {
			name: scopedPath.nameWithExtension,
			basePath: scopedPath,
			findItemByItemPath: (path: Path) => (path.compare(publishedPath) ? source : null),
			customProviders: {
				fragmentProvider: { getArticleList: async () => [] },
				templateProvider: { findArticleByPath: () => undefined },
			},
			load: async () => owner,
		} as unknown as ReadonlyCatalog;
		const tools = {
			name: "tools",
			basePath,
			props: {},
			findItemByItemPath: () => article(".workspace/tools/fragments/shared.md"),
			repo: {
				gvc: {},
				scopedCatalogs: {
					getScopedCatalog: async () => {
						if (unavailable) throw new Error("Published reference is unavailable");
						return owner;
					},
				},
			},
		};
		publishedWorkspace = Object.assign(Object.create(Workspace.prototype), {
			[eventsKey]: createEventEmitter<WorkspaceEvents>(),
			[entriesKey]: new Map([["tools", { name: "tools", basePath, upgrade: async () => tools }]]),
			getFileStructure: () => ({}) as FileStructure,
		});
		const environment = jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("tauri");
		new ScopedCatalogsResolver(publishedWorkspace, {} as RepositoryProvider).mount();
		environment.mockRestore();
	});

	test("finds the published owner through its scoped nested path", async () => {
		expect(await snapshotOf(publishedWorkspace).article(publishedPath)).toBe(source);
	});

	test("resolves a published source using its registered catalog name when the physical folder differs", async () => {
		const entries = Reflect.get(publishedWorkspace, entriesKey) as Map<string, { name: string }>;
		const tools = entries.get("tools");
		entries.delete("tools");
		tools.name = "workspace-tools";
		entries.set("workspace-tools", tools);
		expect(await snapshotOf(publishedWorkspace).article(publishedPath)).toBe(source);
	});

	test("validates a published dependency and rejects a changed published source", async () => {
		const dependency = articleDependency(source, await source.getContent());
		const cache = new ContentCache<string>();
		cache.put("consumer", "parsed published fragment", { list: [dependency], complete: true });
		const fingerprintOf = workspaceDependencies(snapshotOf(publishedWorkspace));

		expect(await cache.take("consumer", new DependencyCheck(fingerprintOf))).toBe("parsed published fragment");
		content = "Changed published fragment";
		expect(await cache.take("consumer", new DependencyCheck(fingerprintOf))).toBeUndefined();
	});

	test("cannot validate an unavailable published reference", async () => {
		const dependency = articleDependency(source, await source.getContent());
		unavailable = true;
		expect(await workspaceDependencies(snapshotOf(publishedWorkspace))(dependency)).toBeUndefined();
	});

	test("distinguishes a missing published article from an unavailable owner", async () => {
		expect(
			await snapshotOf(publishedWorkspace).article(scopedPath.join(new Path("fragments/missing.md"))),
		).toBeNull();
	});

	test("refuses a mutable owner returned for a scoped source", async () => {
		owner = { ...owner, basePath, name: "tools" };
		expect(await snapshotOf(publishedWorkspace).article(publishedPath)).toBeUndefined();
	});

	test("returns undefined when validating a template or fragment whose scope is not ready", async () => {
		const scopes = new ArticleScopes();
		scopes.register("workspace", {
			title: { en: "workspace" },
			resolve: async () => null,
			notReady: async () => ({ state: "loading", text: { en: "Loading" } }),
		});
		const catalog = {
			name: "docs",
			articleScopes: scopes,
			customProviders: {
				fragmentProvider: { getArticle: async () => null },
				templateProvider: { getArticle: async () => null },
			},
		} as unknown as ReadonlyCatalog;
		const deps = workspaceDependencies({
			article: async () => undefined,
			catalog: async () => catalog,
			file: async () => undefined,
		});
		expect(await deps({ kind: "template", key: "docs\nshared", fingerprint: null })).toBeUndefined();
		expect(await deps({ kind: "fragment", key: "docs\nworkspace\nshared", fingerprint: null })).toBeUndefined();
	});
});
