import TestContext from "@app/test/TestContext";
import type { Article } from "@core/FileStructue/Article/Article";
import FrontmatterError from "@core/FileStructue/Article/FrontmatterError";
import ToolsFixture, { md, SKELETON, TOOLS_NAME } from "./toolsFixture";

const BROKEN_GROUP = "---\ntitle: Fragments: broken\norder: 1\n---\n";
const DOCS = { "docs/.doc-root.yaml": "title: Docs\n", "docs/a.md": md("A", "a") };

/** The tests run as DocPortal, which edits nothing; a case about the editor's markdown mode runs as the web. */
const mockEditor = { value: false };
jest.mock("@core-ui/utils/isEditorInstance", () => ({ isEditorInstance: () => mockEditor.value }));
// A page of an article reads the last-visited cookie of a browser this test does not have.
jest.mock("@core/SitePresenter/LastVisited", () =>
	jest.fn().mockImplementation(() => ({
		retain: jest.fn(),
		getLastVisitedArticle: () => null,
		setLastVisitedArticle: jest.fn(),
	})),
);

let fixture: ToolsFixture;

beforeAll(async () => {
	fixture = new ToolsFixture({ ...SKELETON, "fragments/_index.md": BROKEN_GROUP }, DOCS);
	await fixture.start();
});

afterAll(async () => {
	await fixture.dispose();
});

const group = async (folder: string) => {
	const catalog = await fixture.current.getContextlessCatalog(TOOLS_NAME);
	return { catalog, article: catalog.getCategories().find((c) => c.getFileName() === folder) };
};

const presenter = () => fixture.app.sitePresenterFactory.fromContext(new TestContext());

describe("A group of the tools catalog whose frontmatter does not parse", () => {
	test("says so in markdown mode too, which a read-only group does not have", async () => {
		const { catalog, article } = await group("fragments");

		await expect(presenter().getArticlePageData(article, catalog, { mode: "markdown" })).rejects.toBeInstanceOf(
			FrontmatterError,
		);
	});

	test("says so in the ordinary mode, as before", async () => {
		const { catalog, article } = await group("fragments");

		await expect(presenter().getArticlePageData(article, catalog)).rejects.toBeInstanceOf(FrontmatterError);
	});
});

describe("An article asked for in markdown mode by someone who does not edit", () => {
	test("is read from its content, parsed afresh, as there is no markdown mode for them", async () => {
		const catalog = await fixture.current.getContextlessCatalog("docs");
		const article = catalog.getRootCategory().items.find((item) => item.getFileName() === "a") as Article;
		await article.reloadFromDisk();

		const page = await presenter().getArticlePageData(article, catalog, { mode: "markdown" });

		expect(page.mode).toBe("read");
		expect(JSON.stringify(page.mode === "read" && page.content)).toContain('"a"');
	});
});

describe("A group of the tools catalog asked for in markdown mode by an editor", () => {
	afterEach(() => {
		mockEditor.value = false;
	});

	test("opens read-only, with its content, as a read-only item has no markdown mode", async () => {
		mockEditor.value = true;
		const { catalog, article } = await group("templates");

		const page = await presenter().getArticlePageData(article, catalog, { mode: "markdown" });

		expect(page.mode).toBe("read");
		expect(page.mode === "read" && page.content).toBeTruthy();
	});
});
