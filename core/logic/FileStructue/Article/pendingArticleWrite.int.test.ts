import { getConfig } from "@app/config/AppConfig";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import getCommands from "@app/web/commands";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ArticleSaveMode } from "@core/FileStructue/Article/ArticleSaveMode";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { JSONContent } from "@tiptap/core";
import { resolve } from "path";
import getWebFetchService from "../../../../apps/web/src/logic/Api/getWebFetchService";
import { beginArticleWrite } from "./pendingArticleWrite";

/**
 * The bug this guards: a read of an article that races a write for the very same article must not
 * answer from before the write — neither from `parseContent`'s pre-write cache nor with the props the
 * write replaces. `autosave.spec.ts` (e2e) hits this by typing, then switching articles and back
 * before the debounced save lands — too slow and too flaky a way to pin the mechanism down here. What
 * actually closes the window is `beginArticleWrite`, called the way `useSaveArticle` calls it for a
 * content or a title edit: before the write, not from inside it. These tests call it the same way and
 * check the one thing that matters — a concurrent read waits for it.
 *
 * `page/getArticlePageData`'s response shape also depends on `isCatalogReadOnly`, so this
 * deliberately does not parse `data.content` — read-only mode serializes it as a render tree object,
 * not the edit-mode JSON string. What proves the wait worked is `article.getContent()` on the same
 * `Article` object the commands themselves resolve, straight from `getArticleByPathOfCatalog`.
 */

process.env.ROOT_PATH = resolve(__dirname, "pendingArticleWrite_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const catalogRoot = (title: string) => `title: ${title}\nurl: ${title}\n`;
const article = (title: string, body = "original") => `---\ntitle: ${title}\n---\n\n${body}`;

const NEW_TEXT = "written while a read was waiting";
const NEW_TITLE = "Retitled while a read was waiting";
const SOURCE_TEXT = "written from the source view";
const WRITE_BUDGET_MS = 3000;
const tree: JSONContent = {
	type: "doc",
	content: [{ content: [{ text: NEW_TEXT, type: "text" }], type: "paragraph" }],
};

/** Whether `work` settles before `ms` runs out: a write that waits for itself never does. */
const settlesWithin = async (work: Promise<unknown>, ms: number) => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<false>((resolve) => {
		timer = setTimeout(resolve, ms, false);
	});
	try {
		return await Promise.race([work.then(() => true), timeout]);
	} finally {
		clearTimeout(timer);
	}
};

let app: Application;

describe("pendingArticleWrite, wired through the real write and read commands", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), catalogRoot("notes"));
		await dfp.write(p("notes/keep.md"), article("Keep"));
		delete global.app;
		delete global.commands;
		delete global.config;
		// getExecutingEnvironment() maps Jest's VITE_ENVIRONMENT=test to "docportal", which AppConfig
		// always treats as read-only — DesktopModeMiddleware would then refuse the write this test is
		// about before it ever reached the article. The browser
		// session autosave.spec.ts drives is never read-only this way; matching that is the point.
		getConfig().isReadOnly = false;
		app = await getApp();
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("a read of the article waits out a write marked pending for it, and then sees what the write landed", async () => {
		const sp = app.sitePresenterFactory.fromContext(new TestContext());
		const { article: seed, catalog } = await sp.getArticleByPathOfCatalog(["notes", "keep"]);
		const catalogName = catalog.name;
		const articlePath = seed.ref.path.value;

		await expect(seed.getContent()).resolves.toContain("original");

		const fetchSelf = getWebFetchService(() => "/");
		const apiUrlCreator = new ApiUrlCreator("", catalogName, articlePath);

		// Marked pending the way onContentChanged marks it: before the write exists, not from
		// inside it — see pendingArticleWrite.ts for why the difference is the whole point.
		const release = beginArticleWrite(catalogName, articlePath);

		let readSettled = false;
		const read = fetchSelf(apiUrlCreator.getArticlePageData()).then((res) => {
			readSettled = true;
			return res;
		});

		// The read must not have settled yet — nothing has released its mark. Two ticks is enough
		// for a broken awaitPendingArticleWrite (a no-op, or one keyed wrong) to have let it through.
		await Promise.resolve();
		await Promise.resolve();
		expect(readSettled).toBe(false);

		// The write itself, run to completion — same command the real save posts to.
		const writeRes = await fetchSelf(apiUrlCreator.updateArticleContent(), JSON.stringify(tree), MimeTypes.json);
		expect(writeRes.ok).toBe(true);

		release();

		const readRes = await read;
		expect(readRes.ok).toBe(true);

		// Straight off the same Article object the commands resolve — sidesteps content's shape,
		// which depends on isCatalogReadOnly and isn't what this test is about.
		await expect(seed.getContent()).resolves.toContain(NEW_TEXT);
		await expect(seed.getContent()).resolves.not.toContain("original");
	});

	test("a read of the article waits out a props write marked pending for it, and answers with the title it landed", async () => {
		const ctx = new TestContext();
		const sp = app.sitePresenterFactory.fromContext(ctx);
		const { article: seed, catalog } = await sp.getArticleByPathOfCatalog(["notes", "keep"]);
		const catalogName = catalog.name;
		const articlePath = seed.ref.path.value;
		const props = await sp.serializeArticleProps(seed, await catalog.getPathname(seed), catalog);
		expect(props.title).not.toBe(NEW_TITLE);

		const fetchSelf = getWebFetchService(() => "/");
		const apiUrlCreator = new ApiUrlCreator("", catalogName, articlePath);

		// Marked the way onTitleChanged marks it: a props write is an article write like any other.
		const release = beginArticleWrite(catalogName, articlePath);

		let readSettled = false;
		const read = fetchSelf(apiUrlCreator.getArticlePageData()).then((res) => {
			readSettled = true;
			return res;
		});

		await Promise.resolve();
		await Promise.resolve();
		expect(readSettled).toBe(false);

		// What item/updateProps does behind its middlewares: authorization is not what this test is
		// about, and the test environment is not the logged-in web session that command expects.
		const writable = await app.wm.current().getCatalog(catalogName, ctx);
		const item = writable.findItemByItemPath(p(articlePath));
		await writable.updateItemProps(item, { ...props, title: NEW_TITLE }, app.resourceUpdaterFactory);

		release();

		const readRes = await read;
		expect(readRes.ok).toBe(true);
		// The page data serializes the props after the wait — a read let in early answers "Keep".
		const { data } = await readRes.json();
		expect(data.articleProps.title).toBe(NEW_TITLE);
	});

	test("the source view's write answers while its own mark holds the article", async () => {
		const ctx = new TestContext();
		const sp = app.sitePresenterFactory.fromContext(ctx);
		const { article: seed, catalog } = await sp.getArticleByPathOfCatalog(["notes", "keep"]);
		// Called past its middlewares, as in the props test above.
		const { setContent } = getCommands(app).article.features;

		// Marked the way the source view marks its write, and the command below is that very write.
		const release = beginArticleWrite(catalog.name, seed.ref.path.value);
		try {
			const write = setContent.do({
				ctx,
				catalogName: catalog.name,
				articlePath: seed.ref.path,
				content: SOURCE_TEXT,
				mode: ArticleSaveMode.Body,
			});

			await expect(settlesWithin(write, WRITE_BUDGET_MS)).resolves.toBe(true);
			// Parsed from the text it has just written, not answered from the parse the write dropped.
			expect(JSON.stringify(await write)).toContain(SOURCE_TEXT);
		} finally {
			release();
		}
	});
});
