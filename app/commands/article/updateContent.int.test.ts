import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getEditorContent from "@app/commands/article/features/getEditorContent";
import updateContent from "@app/commands/article/updateContent";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { beginArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import User from "@ext/security/logic/User/User";

jest.mock("@core-ui/utils/isEditorInstance", () => ({ isEditorInstance: () => true }));

let root: string;
let app: Application;
let ctx: Context;

const ARTICLE = "docs/refund.md";
const SOURCE = "---\norder: 1\n---\n\n# Возврат платежа\n\nНазвание статьи -- в ее первом заголовке.\n";

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};
const read = (path: string) => readFileSync(join(root, path), "utf-8");

/** What the editor holds: the body without the leading heading, which the editor shows as the title line. */
const openInEditor = () => getEditorContent.do({ ctx, catalogName: "docs", articlePath: new Path(ARTICLE) });
const save = (editTree: unknown) =>
	updateContent.do({ ctx, catalogName: "docs", articlePath: new Path(ARTICLE), editTree: editTree as never });

/** The title the article shows after the save, read back from the file as a fresh catalog would. */
const titleOnDisk = () => {
	const text = read(ARTICLE);
	const frontmatterTitle = /^title: (.+)$/m.exec(text)?.[1];
	const leadingHeading = /^---[\s\S]*?---\s*\n# (.+)$/m.exec(text)?.[1];
	return frontmatterTitle ?? leadingHeading ?? null;
};

describe("saving an article whose title is its leading heading", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-heading-title-"));
		process.env.ROOT_PATH = root;
		write("docs/.doc-root.yaml", "title: Docs\n");
		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		for (const command of [getEditorContent, updateContent]) Reflect.set(command, "_app", app);
	});

	beforeEach(async () => {
		write(ARTICLE, SOURCE);
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path(ARTICLE)).reloadFromDisk(catalog);
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("keeps the title when the article was opened in the editor before the save", async () => {
		const editTree = await openInEditor();
		await save(editTree);
		expect(titleOnDisk()).toBe("Возврат платежа");
	});

	test("keeps the title when the article was reread from disk between opening and saving", async () => {
		const editTree = await openInEditor();
		// a sync, a watcher event or a refresh rereads the file: the in-memory title lifted at opening is gone
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path(ARTICLE)).reloadFromDisk(catalog);
		await save(editTree);
		expect(titleOnDisk()).toBe("Возврат платежа");
	});

	test("saves while the editor holds the article's pending-write mark", async () => {
		const editTree = await openInEditor();
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path(ARTICLE)).reloadFromDisk(catalog);

		// `useSaveArticle` takes the mark at the first edit and drops it when the write returns: the write runs under it.
		const release = beginArticleWrite("docs", ARTICLE);
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const settled = await Promise.race([
				save(editTree).then(() => true),
				new Promise<boolean>((resolve) => {
					timer = setTimeout(() => resolve(false), 3000);
				}),
			]);
			expect(settled).toBe(true);
		} finally {
			clearTimeout(timer);
			release();
		}
		expect(titleOnDisk()).toBe("Возврат платежа");
	});
});
