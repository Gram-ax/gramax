import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Workspace } from "@ext/workspace/Workspace";
import { snapshotOf, workspaceFingerprints } from "./WorkspaceFingerprints";

const article = (path: string) => ({ ref: { path: new Path(path) } }) as unknown as Article;

const inTree = article("docs/main.md");
const fragment = article("docs/.gramax/fragments/f.md");

const catalog = {
	name: "docs",
	findItemByItemPath: (path: Path) => (path.value === inTree.ref.path.value ? inTree : null),
	customProviders: { fragmentProvider: { getArticle: () => undefined, getArticleList: async () => [fragment] } },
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
	const fingerprintOf = workspaceFingerprints(snapshotOf(workspace(async () => undefined)));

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
