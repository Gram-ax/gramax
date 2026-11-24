import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { PrintablePage } from "@ext/print/types";
import collectPrintablePages from "@ext/print/utils/collectPrintablePages";
import User from "@ext/security/logic/User/User";

let root: string;
let app: Application;
let ctx: Context;
let catalog: Catalog;

/** Queues a writer that empties the cache while the parse holds it, as a drop by another part of the app would. */
const dropRightAfterTheParse = (article: Article) => {
	const container = article.parsedContent;
	const write = container.write.bind(container);
	jest.spyOn(container, "write").mockImplementationOnce(async (make) => {
		const parse = write(make);
		void write(() => null);
		await parse;
	});
};

const freshArticle = async () => {
	const article = catalog.findItemByItemPath<Article>(new Path("docs/a.md"));
	await article.parsedContent.write(() => null);
	dropRightAfterTheParse(article);
	return article;
};

describe("A parse whose cached copy is dropped right after it is made", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-parse-then-read-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/a.md", "---\ntitle: A\n---\n\nArticle text\n"],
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

	test("is still handed to whoever asked for it", async () => {
		const article = await freshArticle();

		const parsed = await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);

		expect(JSON.stringify(parsed.renderTree)).toContain("Article text");
		expect(await article.parsedContent.read()).toBeNull();
	});

	test("still lands in the printable pages", async () => {
		const article = await freshArticle();
		const pages: PrintablePage[] = [];

		await collectPrintablePages(
			article,
			catalog,
			ctx,
			[],
			app.parser,
			app.parserContextFactory,
			pages,
			false,
			false,
		);

		expect(JSON.stringify(pages[0].content)).toContain("Article text");
	});

	test("still lands in the page data of the article", async () => {
		const article = await freshArticle();

		const data = await app.sitePresenterFactory.fromContext(ctx).getArticlePageData(article, catalog);

		expect(JSON.stringify(data.content)).toContain("Article text");
	});
});
