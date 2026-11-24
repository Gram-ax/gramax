import { join } from "node:path";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import DiffItemContent from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import Healthcheck from "@ext/healthcheck/logic/Healthcheck";
import { reloadTools } from "../logic/reloadTools";
import ToolsRuntime from "../logic/ToolsRuntime";
import ToolsFixture, { enabled, git, md, SKELETON, TOOLS_NAME, TOOLS_REPOSITORY } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/legal/_index.md": md("Legal"),
	"fragments/legal/req.md": md("Requisites", "Requisites v1"),
	"templates/howto.md": md("How-to", "How-to v1"),
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req"/>'),
	"docs/t.md": md("T", "", "template: howto\n"),
};

let fixture: ToolsFixture;
const ctx = new TestContext();

const runtime = () => ToolsRuntime.find(fixture.current);

const toolsRepo = () => fixture.current.getAllCatalogs().get(TOOLS_NAME).repo;

const open = (article: Article, catalog: ReadonlyCatalog) => {
	const { parser, parserContextFactory } = fixture.app;
	return parseContent(article, catalog, ctx, parser, parserContextFactory);
};

/** An article of another catalog, parsed as a page would parse it. */
const parsed = async (path: string) => {
	const docs = await fixture.current.getContextlessCatalog("docs");
	const article = docs.findItemByItemPath<Article>(new Path(path));
	await open(article, docs);
	return article;
};

const shown = async (path: string) =>
	(await parsed(path)).parsedContent.read((content) => JSON.stringify(content.editTree));

const publishFromWorkingTree = async (message: string) => {
	git(fixture.tools, "add -A");
	git(fixture.tools, `commit -q -m "${message}"`);
	git(fixture.tools, `push -q ${fixture.upstream} HEAD:master`);
	await fixture.fetch();
};

/** One history of the tools: each step starts from the published state the step before left. */
describe("Articles of other catalogs show the tools as they are now", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		git(fixture.upstream, "config receive.denyCurrentBranch updateInstead");
		await fixture.start(undefined, {}, "editor");
	});

	afterEach(async () => {
		await fixture.discardLocalChanges();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("after a fetch moved origin/master", async () => {
		expect(await shown("docs/a.md")).toContain("Requisites v1");
		expect(await shown("docs/t.md")).toContain("How-to v1");

		fixture.commit(
			{
				"fragments/legal/req.md": md("Requisites", "Requisites v2"),
				"templates/howto.md": md("How-to", "How-to v2"),
			},
			"v2",
		);
		await fixture.fetch();
		const repo = toolsRepo();
		await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: true });
		await fixture.settle();

		expect(await shown("docs/a.md")).toContain("Requisites v2");
		expect(await shown("docs/t.md")).toContain("How-to v2");
	});

	test("after an edit in the tools catalog, and after its publication", async () => {
		git(fixture.tools, "merge -q --ff-only origin/master");
		await fixture.notify([{ relPath: "", kind: { type: "rescan" } }]);
		expect(await shown("docs/a.md")).toContain("Requisites v2");

		await fixture.edit({ "fragments/legal/req.md": md("Requisites", "Requisites v3") });
		expect(await shown("docs/a.md")).toContain("Requisites v3");

		await publishFromWorkingTree("v3");
		const repo = toolsRepo();
		await repo.events.emit("publish", { repo });
		await fixture.settle();

		expect(await runtime().reader.unpublished()).toBe(0);
		expect(await shown("docs/a.md")).toContain("Requisites v3");
		const resolved = await runtime().reader.resolve("fragment", "req");
		expect(resolved.owner.name).not.toBe(TOOLS_NAME);
	});

	test("after the changes are discarded", async () => {
		await fixture.edit({ "fragments/legal/req.md": md("Requisites", "Requisites, not kept") });
		expect(await shown("docs/a.md")).toContain("Requisites, not kept");

		await toolsRepo().gvc.discard([new Path("fragments/legal/req.md")]);
		await fixture.settle();

		expect(await shown("docs/a.md")).toContain("Requisites v3");
	});

	test("after a pull, the way a portal's webhook or auto-pull updates the tools", async () => {
		const tools = (await fixture.current.getContextlessCatalog(TOOLS_NAME)) as Catalog;
		fixture.commit({ "fragments/legal/req.md": md("Requisites", "Requisites, pulled") }, "pulled");
		git(fixture.tools, `pull -q --ff-only ${fixture.upstream} master`);
		await fixture.fetch();

		await tools.repo.events.emit("sync", { repo: tools.repo, isVersionChanged: true });
		await fixture.settle();

		expect(await shown("docs/a.md")).toContain("Requisites, pulled");
		expect(await runtime().reader.unpublished()).toBe(0);
	});

	test("after the repository object of the tools catalog is replaced, from the new object only", async () => {
		const tools = (await fixture.current.getContextlessCatalog(TOOLS_NAME)) as Catalog;
		const previous = tools.repo;
		tools.setRepository(
			await fixture.app.rp.getRepositoryByPath(tools.basePath, fixture.current.getFileProvider()),
		);
		expect(tools.repo).not.toBe(previous);
		await fixture.settle();

		const article = await parsed("docs/a.md");
		fixture.commit({ "fragments/legal/req.md": md("Requisites", "Requisites v4") }, "v4");
		await fixture.fetch();

		await previous.events.emit("fetch", { repo: previous, force: false, remoteHeadChanged: true });
		await fixture.settle();
		expect(article.isParseStale()).toBe(false);

		// Whatever the remote's default branch did: origin/master moved.
		await tools.repo.events.emit("fetch", { repo: tools.repo, force: false, remoteHeadChanged: false });
		await fixture.settle();
		expect(article.isParseStale()).toBe(true);
		expect(await shown("docs/a.md")).toContain("Requisites v4");
	});

	test("after the tools are loaded again, which drops unpublished changes", async () => {
		await fixture.edit({ "fragments/legal/req.md": md("Requisites", "Requisites, lost on reload") });
		expect(await shown("docs/a.md")).toContain("Requisites, lost on reload");
		expect(await runtime().reader.unpublished()).toBe(1);

		const workspace = fixture.current;
		await reloadTools(runtime(), {
			confirmed: "1",
			clone: (lease) =>
				runtime().clone(
					async () => {
						git(fixture.workspace, `clone -q ${fixture.upstream} .workspace/tools`);
						git(fixture.tools, `remote set-url origin https://gitlab.test/${TOOLS_REPOSITORY}.git`);
						await RepositoryProvider.resetRepo();
						await workspace.addCatalog(
							await workspace.getFileStructure().getCatalogByPath(runtime().folder),
						);
						return { ok: true };
					},
					undefined,
					lease,
				),
		});

		expect(await runtime().reader.unpublished()).toBe(0);
		expect(await shown("docs/a.md")).toContain("Requisites v4");
		expect(enabled(await runtime().state()).status).toBe("ready");
	});
});

const EMBEDDING = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req" type="workspace"/>'),
	"docs/plain.md": md("Plain", "Nothing embedded"),
};

/** Publishes a new text of the fragment and lets the application hear of it the way a fetch tells it. */
const publishRequisites = async (text: string) => {
	fixture.commit({ "fragments/legal/req.md": md("Requisites", text) }, text);
	await fixture.fetch();
	const repo = toolsRepo();
	await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: true });
	await fixture.settle();
};

describe("A change of the tools leaves what embeds them readable, wherever it lives, and leaves the rest alone", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, EMBEDDING);
		const docs = join(fixture.workspace, "docs");
		git(docs, "init -q -b master");
		git(docs, "add -A");
		git(docs, 'commit -q -m "docs"');
		await fixture.start(undefined, {}, "editor");
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("whoever parsed before the change and reads the cache after it still finds a parse", async () => {
		const docs = await fixture.current.getContextlessCatalog("docs");
		const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
		await open(article, docs);

		await publishRequisites("Requisites v2");
		const read = await article.parsedContent.read();

		expect(JSON.stringify(read?.renderTree)).toContain("Requisites v1");
		expect(await shown("docs/a.md")).toContain("Requisites v2");
	});

	test("a healthcheck that a change of the tools lands in reports no markdown error", async () => {
		const catalog = await fixture.current.getCatalog("docs", ctx);
		await fixture.app.sitePresenterFactory.fromContext(ctx).parseAllItems(catalog);

		await publishRequisites("Requisites v3");
		const errors = await new Healthcheck(
			fixture.current.getFileProvider(),
			catalog,
			"https://app.gram.ax",
		).checkCatalog();

		expect(errors.markup).toEqual([]);
	});

	test("an article that embeds no tools keeps its parse", async () => {
		const plain = await parsed("docs/plain.md");
		const before = plain.parsedContent.peek();

		await publishRequisites("Requisites v4");

		expect(plain.parsedContent.peek() === before).toBe(true);
		expect(plain.isParseStale()).toBe(false);
	});

	test("an article of the catalog read at a git reference shows the new tools", async () => {
		const docs = (await fixture.current.getContextlessCatalog("docs")) as Catalog;
		const scoped = await docs.repo.scopedCatalogs.getScopedCatalog(
			docs.basePath,
			fixture.current.getFileStructure(),
			{
				reference: "refs/heads/master",
			},
		);
		const article = scoped.getContentItems().find((item) => item.getFileName() === "a");
		const shownThere = async () => JSON.stringify((await open(article, scoped)).editTree);
		expect(await shownThere()).toContain("Requisites v4");

		await publishRequisites("Requisites v5");

		expect(await shownThere()).toContain("Requisites v5");
	});

	test("the diff of an article shows the tools as they are now", async () => {
		const docs = (await fixture.current.getContextlessCatalog("docs")) as Catalog;
		const { parser, parserContextFactory } = fixture.app;
		const diff = new DiffItemContent(docs, fixture.current.getFileStructure());
		const articleParser = new ArticleParser(ctx, parser, parserContextFactory);
		const shownInDiff = async () =>
			JSON.stringify((await diff.getContent("workdir", new Path("a.md"), articleParser, false, docs)).editTree);
		await shownInDiff();

		await publishRequisites("Requisites v6");

		expect(await shownInDiff()).toContain("Requisites v6");
	});
});
