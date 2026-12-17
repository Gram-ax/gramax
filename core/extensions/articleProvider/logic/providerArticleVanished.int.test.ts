import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";

let root: string;
let app: Application;
let catalog: Catalog;

const fragment = (title: string) => `---\ntitle: ${title}\n---\n\nFragment text\n`;

const provider = () => catalog.customProviders.fragmentProvider;
const foundByPath = (path: string) => itemAtItemPath(catalog, catalog.getItemRefPath(new Path(path)));

describe("A fragment whose file is taken away under the provider", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-provider-vanished-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/.gramax/fragments/note.md", fragment("Note")],
			["docs/.gramax/snippets/legacy.md", fragment("Legacy")],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
		catalog = await app.wm.current().getContextlessCatalog("docs");
	}, 60_000);

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	// Not every deletion goes through `remove`: the sync, a branch switch or a reset takes the file
	// away, and reading again used to add what is there without letting go of what is not.
	test("is gone from the provider and from the catalog after the next read", async () => {
		expect(await provider().getArticle("note")).toBeDefined();
		expect(await foundByPath(".gramax/fragments/note.md")).not.toBeNull();

		rmSync(join(root, "docs/.gramax/fragments/note.md"));
		await provider().readArticles();

		expect(await provider().getArticle("note")).toBeUndefined();
		expect(await foundByPath(".gramax/fragments/note.md")).toBeNull();
	});

	// The fragments provider reads two roots, the old OPFS one among them: a read of one root says
	// nothing about the articles of the other.
	test("leaves the articles of a root the read did not walk alone", async () => {
		expect(await provider().getArticle("legacy")).toBeDefined();

		await provider().readArticles();

		expect(await provider().getArticle("legacy")).toBeDefined();
	});

	test("takes the whole directory with it when that is what went away", async () => {
		writeFileSync(join(root, "docs/.gramax/fragments/note.md"), fragment("Note"));
		await provider().readArticles();
		expect(await provider().getArticle("note")).toBeDefined();

		rmSync(join(root, "docs/.gramax/fragments"), { force: true, recursive: true });
		await provider().readArticles();

		expect(await provider().getArticle("note")).toBeUndefined();
		expect(await provider().getArticle("legacy")).toBeDefined();
		expect(await foundByPath(".gramax/fragments/note.md")).toBeNull();
	});
});
