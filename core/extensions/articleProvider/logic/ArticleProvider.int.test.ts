import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import User from "@ext/security/logic/User/User";

let root: string;
let app: Application;
let ctx: Context;
let catalog: Catalog;

const openFragment = () =>
	catalog.customProviders.fragmentProvider.getTree("note", app.parser, app.parserContextFactory, ctx);

describe("A fragment opened in its editor", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-provider-tree-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/.gramax/fragments/note.md", "---\ntitle: Note\n---\n\nFragment text\n"],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		catalog = await app.wm.current().getContextlessCatalog("docs");
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	afterEach(() => jest.restoreAllMocks());

	test("is parsed once however often it is opened", async () => {
		const parse = jest.spyOn(app.parser, "parse");

		await openFragment();
		await openFragment();

		expect(parse).toHaveBeenCalledTimes(1);
	});

	// Git hands `.gramax` paths back in a conflict, so a fragment has to be findable by its path --
	// from its provider, which is the only thing that holds it. The tree is the other half of the
	// rule: an item there would reach navigation, search and export.
	test("is found by its path, by its provider, and stays out of the catalog tree", async () => {
		const provider = catalog.customProviders.fragmentProvider;
		await provider.getArticleList();
		const note = await provider.getArticle("note");

		expect(await provider.findArticleByPath(note.ref.path)).toBe(note);
		expect(await itemAtItemPath(catalog, note.ref.path)).toBe(note);
		expect(catalog.findItemByItemPath(note.ref.path)).toBeNull();
		expect(catalog.getItems().map((item) => item.ref.path.value)).not.toContain(note.ref.path.value);
	});

	test("is parsed again once the content it embeds has changed", async () => {
		await openFragment();
		(await catalog.customProviders.fragmentProvider.getArticle("note")).markParseStale();
		const parse = jest.spyOn(app.parser, "parse");

		expect(JSON.stringify(await openFragment())).toContain("Fragment text");
		expect(parse).toHaveBeenCalledTimes(1);
	});
});
