import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import ResourceManager from "@core/Resource/ResourceManager";
import ResourceTrash from "@core/Resource/ResourceTrash";
import { catalogVideoFilePath } from "@ext/media/logic/openArticleFiles";

const md = (title: string, body = "") => `---\ntitle: ${title}\n---\n\n${body}\n`;

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/article.md": md("Article", '<video path="./article.mp4" />'),
	"docs/article.mp4": "first video",
	"docs/article.png": "cover",
	"docs/second.mp4": "second video",
	"docs/sub/other.md": md("Other"),
	"docs/moved/_index.md": md("Moved"),
	"docs/moved/other.mp4": "a video already there",
	"docs/folder.mp4/inside.mp4": "a folder named as a video",
	"more/.doc-root.yaml": "title: More\n",
	"more/page.md": md("Page"),
	"more/clip.mp4": "another catalog's video",
	"more/private.md": md("Private"),
};

let tmp: string;
let root: string;
let commands: CommandTree;
let app: Application;

const ctx = () => new TestContext();
const at = (path: string) => join(root, path);
const read = (path: string) => (existsSync(at(path)) ? readFileSync(at(path), "utf8") : null);
const trashEntries = () => (existsSync(at(".workspace/trash")) ? readdirSync(at(".workspace/trash")) : []);

const article = { catalogName: "docs", articlePath: "docs/article.md" };

const trash = async (src: string, of = article) => {
	const command = commands.article.video.trash;
	await command.do(command.params(ctx(), { ...of, src }, undefined));
};

const restore = async (src: string, of = article) => {
	const command = commands.article.video.restore;
	return command.do(command.params(ctx(), { ...of, src }, undefined));
};

const bring = async (src: string, to: { catalogName: string; articlePath: string }) => {
	const command = commands.article.video.bring;
	const query = { ...to, src, fromCatalogName: article.catalogName, fromArticlePath: article.articlePath };
	return command.do(command.params(ctx(), query, undefined));
};

describe("A file an edit takes out of an article", () => {
	beforeEach(async () => {
		tmp = mkdtempSync(join(tmpdir(), "gx-resource-trash-"));
		root = join(tmp, "workspace");
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(at(path)), { recursive: true });
			writeFileSync(at(path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		delete process.env.GES_URL;
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		rmSync(tmp, { recursive: true, force: true });
	});

	test("leaves a cover where it is: a picture goes to the trash of the editor", async () => {
		await trash("./article.png");
		expect(read("docs/article.png")).toBe("cover");
	});

	test("does not come back over a file that took its path", async () => {
		await trash("./article.mp4");
		writeFileSync(at("docs/article.mp4"), "written outside the app");

		expect(await restore("./article.mp4")).toBe(false);
		expect(read("docs/article.mp4")).toBe("written outside the app");
	});

	test("is copied without holding up a save of the article it is copied to", async () => {
		let release: () => void;
		let reach: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const reached = new Promise<void>((resolve) => (reach = resolve));
		const copy = DiskFileProvider.prototype.copy;
		jest.spyOn(DiskFileProvider.prototype, "copy").mockImplementation(async function (
			this: DiskFileProvider,
			...args
		) {
			reach();
			await released;
			return copy.apply(this, args);
		});
		const brought = bring("./article.mp4", { catalogName: "docs", articlePath: "docs/sub/other.md" });
		await reached;

		// Finishes while the copy is held; behind the article's lock it would wait out the test's timeout.
		await commands.article.updateContent.do({
			ctx: ctx(),
			catalogName: "docs",
			articlePath: new Path("docs/sub/other.md"),
			editTree: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Edited" }] }] },
		});
		release();

		expect(await brought).toEqual({ path: "./other.mp4", lfs: false });
		expect(read("docs/sub/other.mp4")).toBe("first video");
		expect(existsSync(at(".workspace/parts")) ? readdirSync(at(".workspace/parts")) : []).toEqual([]);
	});

	test("copied while its article moves into another section takes a name free there", async () => {
		let release: () => void;
		let reach: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const reached = new Promise<void>((resolve) => (reach = resolve));
		const copy = DiskFileProvider.prototype.copy;
		jest.spyOn(DiskFileProvider.prototype, "copy").mockImplementation(async function (
			this: DiskFileProvider,
			...args
		) {
			reach();
			await released;
			return copy.apply(this, args);
		});
		const brought = bring("./article.mp4", { catalogName: "docs", articlePath: "docs/sub/other.md" });
		await reached;

		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const other = catalog.findItemByItemPath(new Path("docs/sub/other.md"));
		const to = { path: new Path("docs/moved/other.md"), storageId: other.ref.storageId };
		await catalog.moveItem(other.ref, to, app.resourceUpdaterFactory.withContext(ctx()));
		release();

		const { path } = await brought;
		expect(path).not.toBe("./other.mp4");
		expect(read("docs/moved/other.mp4")).toBe("a video already there");
		expect(read(`docs/moved/${path.slice(2)}`)).toBe("first video");
	});

	test("copied while the parse of the article it is copied to is dropped still lands next to that article", async () => {
		let release: () => void;
		let reach: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const reached = new Promise<void>((resolve) => (reach = resolve));
		const copy = DiskFileProvider.prototype.copy;
		jest.spyOn(DiskFileProvider.prototype, "copy").mockImplementation(async function (
			this: DiskFileProvider,
			...args
		) {
			reach();
			await released;
			return copy.apply(this, args);
		});
		const brought = bring("./article.mp4", { catalogName: "docs", articlePath: "docs/sub/other.md" });
		await reached;

		const catalog = await app.wm.current().getContextlessCatalog("docs");
		await catalog.findItemByItemPath<Article>(new Path("docs/sub/other.md")).parsedContent.write(() => null);
		release();

		expect(await brought).toEqual({ path: "./other.mp4", lfs: false });
		expect(read("docs/sub/other.mp4")).toBe("first video");
	});

	test("stays where it is while another article of its folder shows it", async () => {
		writeFileSync(at("docs/also.md"), md("Also", '<video path="./article.mp4" />'));

		await trash("./article.mp4");

		expect(read("docs/article.mp4")).toBe("first video");
		expect(trashEntries()).toHaveLength(0);
	});

	test("is moved out of the trash to another catalog's article once cut", async () => {
		await trash("./article.mp4");

		expect(await bring("./article.mp4", { catalogName: "more", articlePath: "more/page.md" })).toEqual({
			path: "./page.mp4",
			lfs: false,
		});
		expect(read("more/page.mp4")).toBe("first video");
		expect(trashEntries()).toHaveLength(0);
	});

	test.each([".", "./", "..", "./sub", "./folder.mp4", "./article.md", "../more/page.md", "../more/clip.mp4"])(
		"stays where it is when %s is not a video file of the article's catalog",
		async (src) => {
			await trash(src);

			expect(trashEntries()).toHaveLength(0);
			for (const path of Object.keys(FILES)) expect(read(path)).toBe(FILES[path]);
		},
	);

	test.each(["../more/private.md", "../more/clip.mp4", "./folder.mp4", "../../outside.mp4"])(
		"is not brought from %s",
		async (src) => {
			writeFileSync(join(tmp, "outside.mp4"), "outside the workspace");

			expect(await bring(src, { catalogName: "docs", articlePath: "docs/sub/other.md" })).toBeNull();
			expect(readdirSync(at("docs/sub"))).toEqual(["other.md"]);
		},
	);

	test("comes back without the file another window put in the trash in the same millisecond", async () => {
		const now = jest.spyOn(Date, "now").mockReturnValue(Date.now());
		const count = Reflect.get(ResourceTrash, "_count");
		try {
			await trash("./article.mp4");
			// Another window counts its own entries just the same.
			Reflect.set(ResourceTrash, "_count", count);
			await trash("./second.mp4");
		} finally {
			now.mockRestore();
		}
		expect(trashEntries()).toHaveLength(2);

		expect(await restore("./article.mp4")).toBe(true);
		expect(trashEntries()).toHaveLength(1);
		expect(await restore("./second.mp4")).toBe(true);
		expect(read("docs/second.mp4")).toBe("second video");
		expect(trashEntries()).toHaveLength(0);
	});

	test("moves the file under the lock of the article's content, as an upload does", async () => {
		const catalog = await app.wm.current().getCatalog("docs", ctx());
		const fp = app.wm.current().getFileProvider();
		const opened = catalog.findItemByItemRef<Article>(fp.getItemRef(new Path("docs/article.md")));
		const move = fp.move.bind(fp);
		let reachMove: () => void;
		const reachedMove = new Promise<void>((resolve) => (reachMove = resolve));
		let letMove: () => void;
		const mayMove = new Promise<void>((resolve) => (letMove = resolve));
		jest.spyOn(fp, "move").mockImplementation(async (from, to) => {
			reachMove();
			await mayMove;
			await move(from, to);
		});

		const trashing = trash("./article.mp4");
		await reachedMove;
		let seenByWrite: string;
		const writing = opened.parsedContent.write((p) => {
			seenByWrite = read("docs/article.mp4");
			return p;
		});
		letMove();
		await Promise.all([trashing, writing]);

		expect(seenByWrite).toBeNull();
	});

	test("comes back after a day when an article next to it still names it: the edit that took it out was not saved", async () => {
		await trash("./article.mp4");
		const fp = app.wm.current().getFileProvider();

		await new ResourceTrash(fp).sweep(Date.now() + 25 * 60 * 60 * 1000);

		expect(read("docs/article.mp4")).toBe("first video");
		expect(trashEntries()).toHaveLength(0);
	});

	test("stays in the trash a day", async () => {
		await trash("./second.mp4");
		const fp = app.wm.current().getFileProvider();

		await new ResourceTrash(fp).sweep(Date.now() + 60 * 60 * 1000);
		expect(trashEntries()).toHaveLength(1);

		const remove = jest.spyOn(fp, "delete");
		await new ResourceTrash(fp).sweep(Date.now() + 25 * 60 * 60 * 1000);
		expect(trashEntries()).toHaveLength(0);
		expect(remove).toHaveBeenCalledWith(expect.anything(), true);
	});
});

describe("A file of a video block an edit may move", () => {
	const of = (src: string) => {
		const resourceManager = new ResourceManager(null, new Path("docs/sub"));
		return catalogVideoFilePath({ basePath: new Path("docs") }, resourceManager, new Path(src))?.value ?? null;
	};

	test("is a video inside the catalog", () => {
		expect(of("./clip.mp4")).toBe("docs/sub/clip.mp4");
		expect(of("../clip.WEBM")).toBe("docs/clip.WEBM");
	});

	test.each([
		"../.git/lfs/objects/clip.mp4",
		"./.GIT/clip.mp4",
		"../../more/clip.mp4",
		"../",
		"./clip.md",
		"./cover.png",
	])("is never %s", (src) => {
		expect(of(src)).toBeNull();
	});
});
