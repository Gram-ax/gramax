import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import ArticleRelations from "@core/Resource/ArticleRelations";
import type { ModulithService } from "@ext/serach/modulith/ModulithService";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "relations_tests");
process.env.GX_PARSE_CACHE_WATCHDOG = "0";
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}`;
const FIXTURE: Record<string, string> = {
	"docs/.doc-root.yaml": "title: docs\nurl: docs\n",
	"docs/a.md": article("A", "to [b](./b.md) and [c](./section/c.md)"),
	"docs/b.md": article("B", "back to [a](./a.md)"),
	"docs/plain.md": article("Plain", "no links"),
	"docs/section/_index.md": article("Section", "section text"),
	"docs/section/c.md": article("C", 'shows a fragment\n\n<fragment id="shared"/>\n\nand [b](../b.md)'),
	"docs/.gramax/fragments/shared.md": article("Shared", "fragment text"),
};

let app: Application;
let running = false;

const stop = async () => {
	if (!running) return;
	running = false;
	const service: ModulithService = Reflect.get(app.searcherManager.getSearcher(), "_service");
	await Reflect.get(service, "_flushCommitClient").call(service);
};

/** A fresh application on the same folders after a search pass: what a restart of the editor sees. */
const restart = async () => {
	await stop();
	delete global.app;
	delete global.commands;
	delete global.config;
	// An editor, not a portal: the catalog's files are its to change, its name collisions too.
	getConfig().isReadOnly = false;
	app = await getApp();
	running = true;
	createCommands(app);
	await app.searcherManager.getSearcher().updateIndex({ force: true });
};

const ctx = new TestContext();
const catalogOf = async () => (await app.wm.current().getCatalog("docs", ctx)) as ContextualCatalog;

/** A parse for the purpose, counted: a reader's parse otherwise. */
const counted = (catalog: ContextualCatalog) => {
	const parsed: string[] = [];
	const sp = app.sitePresenterFactory.fromContext(ctx);
	const parse = async (article: Article) => {
		parsed.push(article.ref.path.value);
		await sp.parseIfParsable(catalog, article);
	};
	return { parsed, parse };
};

const paths = (articles: Article[]) => articles.map((article) => article.ref.path.value).sort();

describe("Links between articles from the search's parse cache", () => {
	beforeEach(async () => {
		await stop();
		await dfp.delete(p("."));
		for (const [path, content] of Object.entries(FIXTURE)) await dfp.write(p(path), content);
		await restart();
		await restart();
	});

	afterAll(async () => {
		await stop();
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("are those a parse of every article gives, and no article is parsed for them", async () => {
		const catalog = await catalogOf();
		const { parsed, parse } = counted(catalog);

		const backlinks = paths(await app.relations.backlinksOf(catalog, p("docs/b.md"), parse));
		const showing = paths(await app.relations.showingFragment(catalog, "shared", parse));

		expect(parsed).toEqual([]);
		const full = new ArticleRelations();
		const fully = counted(catalog);
		expect(backlinks).toEqual(paths(await full.backlinksOf(catalog, p("docs/b.md"), fully.parse)));
		expect(showing).toEqual(paths(await full.showingFragment(catalog, "shared", fully.parse)));
		expect(backlinks).toEqual(["docs/a.md", "docs/section/c.md"]);
		expect(showing).toEqual(["docs/section/c.md"]);
	});

	test("follow an article changed on disk, parsing only it", async () => {
		await dfp.write(p("docs/a.md"), article("A", "only [c](./section/c.md) now"));
		await app.wm.current().refreshCatalog("docs");
		const catalog = await catalogOf();
		const { parsed, parse } = counted(catalog);

		expect(paths(await app.relations.backlinksOf(catalog, p("docs/b.md"), parse))).toEqual(["docs/section/c.md"]);
		expect(parsed).toEqual(["docs/a.md"]);
	});

	test("follow an article edited in the app, from its parse in memory", async () => {
		const catalog = await catalogOf();
		const a = catalog.findItemByItemPath<Article>(p("docs/a.md"));
		await a.updateContent("no links any more");
		const sp = app.sitePresenterFactory.fromContext(ctx);
		await sp.parseIfParsable(catalog, a);
		const { parsed, parse } = counted(catalog);

		expect(paths(await app.relations.backlinksOf(catalog, p("docs/b.md"), parse))).toEqual(["docs/section/c.md"]);
		expect(parsed).toEqual([]);
	});

	test("follow a link without an extension to an article created after the parse", async () => {
		await dfp.write(p("docs/plain.md"), article("Plain", "to [d](./d), which is not there yet"));
		await restart();
		await dfp.write(p("docs/d.md"), article("D", "d text"));
		await app.wm.current().refreshCatalog("docs");
		const catalog = await catalogOf();
		const { parse } = counted(catalog);

		expect(paths(await app.relations.backlinksOf(catalog, p("docs/d.md"), parse))).toEqual(["docs/plain.md"]);
	});

	test("uses cached extensionless links while they resolve to the same article", async () => {
		await dfp.write(p("docs/plain.md"), article("Plain", "to [b](./b) without an extension"));
		await restart();
		await restart();
		const catalog = await catalogOf();
		const { parsed, parse } = counted(catalog);

		expect(paths(await app.relations.backlinksOf(catalog, p("docs/b.md"), parse))).toContain("docs/plain.md");
		expect(parsed).not.toContain("docs/plain.md");
	});

	test("rechecks a tree-dependent parse when an article is created in the open catalog", async () => {
		await dfp.write(p("docs/plain.md"), article("Plain", "to [d](./d), which is not there yet"));
		await restart();
		const catalog = await catalogOf();
		const { parse } = counted(catalog);
		expect(await app.relations.backlinksOf(catalog, p("docs/d.md"), parse)).toEqual([]);

		await catalog.deref.createArticle(
			app.resourceUpdaterFactory.withContext(ctx),
			article("D", "d text"),
			undefined,
			true,
			undefined,
			"d",
		);

		expect(paths(await app.relations.backlinksOf(catalog, p("docs/d.md"), parse))).toEqual(["docs/plain.md"]);
	});

	test("let a direct move rewrite a link without an extension from a cold cache", async () => {
		await dfp.write(p("docs/plain.md"), article("Plain", "to [b](./b) without an extension"));
		await dfp.write(p("docs/b.md"), "# Heading B\n\nBody");
		await restart();
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const b = catalog.findItemByItemPath<Article>(p("docs/b.md"));
		const makeResourceUpdater = app.resourceUpdaterFactory.withContext(ctx);

		const moved = await catalog.moveItem(
			b.ref,
			{ path: p("docs/section/b.md"), storageId: b.ref.storageId },
			makeResourceUpdater,
			[],
		);

		expect(moved.getTitle()).toBe("Heading B");
		expect(await dfp.read(p("docs/section/b.md"))).toContain("title: Heading B");
		expect(await dfp.read(p("docs/plain.md"))).toContain("[b](./section/b.md)");
	});

	test("rewrite an extensionless link when its target becomes a section", async () => {
		await dfp.write(p("docs/plain.md"), article("Plain", "to [b](./b) without an extension"));
		await restart();
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const b = catalog.findItemByItemPath<Article>(p("docs/b.md"));

		await catalog.createCategoryByArticle(app.resourceUpdaterFactory.withContext(ctx), b);

		expect(await dfp.read(p("docs/plain.md"))).toContain("[b](./b/_index.md)");
	});

	test("show Markdown headings as titles on both panels with a warm disk cache", async () => {
		await dfp.write(p("docs/a.md"), "# Heading A\n\nTo [b](./b.md)");
		await dfp.write(p("docs/b.md"), "# Heading B\n\nBody");
		await restart();
		await restart();
		const commands = createCommands(app);

		const outgoing = await commands.catalog.links.links.getLinks.do({
			ctx,
			catalogName: "docs",
			articlePath: "docs/a.md",
		});
		const incoming = await commands.catalog.links.backlinks.getBacklinks.do({
			ctx,
			catalogName: "docs",
			articlePath: "docs/b.md",
		});

		expect(outgoing).toEqual([{ title: "Heading B", pathname: expect.any(String) }]);
		expect(incoming).toContainEqual({ title: "Heading A", pathname: expect.any(String) });
	});

	test("let a catalog heal a name collision as it loads, its cache on disk", async () => {
		await dfp.write(p("docs/c.md"), article("C twin", "links [b](./b.md)"));
		await dfp.write(p("docs/c/_index.md"), article("C section", "own text"));
		await restart();

		expect(await app.wm.current().getContextlessCatalog("docs")).toBeDefined();
	}, 30_000);

	test("let a move rewrite the links to it, parsing only the articles that link there", async () => {
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const b = catalog.findItemByItemPath<Article>(p("docs/b.md"));
		await catalog.moveItem(
			b.ref,
			{ path: p("docs/section/b.md"), storageId: b.ref.storageId },
			app.resourceUpdaterFactory.withContext(ctx),
			[],
		);

		expect(await dfp.read(p("docs/a.md"))).toContain("[b](./section/b.md)");
		expect(await dfp.read(p("docs/section/c.md"))).toContain("[b](./b.md)");
		const plain = catalog.findItemByItemPath<Article>(p("docs/plain.md"));
		expect(await plain.parsedContent.isNull()).toBe(true);
	});
});
