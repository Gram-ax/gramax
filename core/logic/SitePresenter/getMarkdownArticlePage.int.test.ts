import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { MarkdownArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { resolve } from "path";

// The markdown view belongs to the editor; the last-visited cookie belongs to a browser this test does not have.
jest.mock("@core-ui/utils/isEditorInstance", () => ({ isEditorInstance: () => true }));
jest.mock("@core/SitePresenter/LastVisited", () =>
	jest.fn().mockImplementation(() => ({
		retain: jest.fn(),
		getLastVisitedArticle: () => null,
		setLastVisitedArticle: jest.fn(),
	})),
);

process.env.ROOT_PATH = resolve(__dirname, "getMarkdownArticlePage_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

let app: Application;

describe("the markdown view of an article", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: notes\nurl: notes\n");
		await dfp.write(p("notes/later.md"), "---\ntitle: Later\n---\n\nbody\n");
		delete global.app;
		delete global.commands;
		delete global.config;
		app = await getApp();
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("shows the whole file when its properties broke after the catalog was read", async () => {
		const sp = app.sitePresenterFactory.fromContext(new TestContext());
		const { article, catalog } = await sp.getArticleByPathOfCatalog(["notes", "later"]);
		// Broken outside Gramax once the scan has read it: a pull, an editor.
		const broken = "---\ntitle: Later: now broken\n---\n\nbody\n";
		await dfp.write(p("notes/later.md"), broken);

		const data = (await sp.getArticlePageData(article, catalog, { mode: "markdown" })) as MarkdownArticlePageData;

		expect(data.isWholeFile).toBe(true);
		expect(data.frontmatterErrorLine).toBe(2);
		expect(data.content).toBe(broken);
	});
});
