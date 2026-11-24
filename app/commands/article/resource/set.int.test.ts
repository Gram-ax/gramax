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
import type { UpdateItemProps } from "@core/FileStructue/Item/Item";
import { MAX_FILE_SIZE } from "@core/Resource/assertMaxFileSize";
import CookieMock from "@ext/wordExport/tests/CookieMock";

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/article.md": "---\ntitle: Article\n---\n\nText\n",
	"docs/moved/_index.md": "---\ntitle: Moved\n---\n",
	"docs/sibling.md": "---\ntitle: Sibling\n---\n\nText\n",
};

const VIDEO = Buffer.from("a video that takes long to write");

let tmp: string;
let root: string;
let commands: CommandTree;
let app: Application;

const ctx = () => new TestContext();
const at = (path: string) => join(root, path);
const parts = () => (existsSync(at(".workspace/parts")) ? readdirSync(at(".workspace/parts")) : []);

/** Holds the write of the video's bytes until `release`; `reached` settles once the write has started. */
const holdVideoWrite = () => {
	let release: () => void;
	let reach: () => void;
	const released = new Promise<void>((resolve) => (release = resolve));
	const reached = new Promise<void>((resolve) => (reach = resolve));
	const write = DiskFileProvider.prototype.write;
	jest.spyOn(DiskFileProvider.prototype, "write").mockImplementation(async function (
		this: DiskFileProvider,
		...args
	) {
		if (args[1] === VIDEO) {
			reach();
			await released;
		}
		return write.apply(this, args);
	});
	return { reached, release: () => release() };
};

const upload = (signal?: AbortSignal, data = VIDEO, articlePath = "docs/article.md", src = "article.mp4") => {
	const command = commands.article.resource.set;
	const query = { catalogName: "docs", articlePath, src };
	return command.do(command.params(ctx(), query, { data }, signal));
};

const saveArticle = () =>
	commands.article.updateContent.do({
		ctx: ctx(),
		catalogName: "docs",
		articlePath: new Path("docs/article.md"),
		editTree: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Edited" }] }] },
	});

describe("A file saved into an article", () => {
	beforeEach(async () => {
		tmp = mkdtempSync(join(tmpdir(), "gx-resource-set-"));
		root = join(tmp, "workspace");
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(at(path)), { recursive: true });
			writeFileSync(at(path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		rmSync(tmp, { recursive: true, force: true });
	});

	test("keeps neither the article's save nor a read of its page waiting while its bytes are written", async () => {
		const held = holdVideoWrite();
		const uploaded = upload();
		await held.reached;

		// Both finish while the write is held; behind the article's lock they would wait out the test's timeout.
		await saveArticle();
		const reader = { ...(await app.contextFactory.fromWeb({ language: "ru" })), cookie: new CookieMock("") };
		await commands.page.getArticlePageData.do({ ctx: reader, path: "docs/article" });

		held.release();
		expect(await uploaded).toEqual({ path: "./article.mp4", lfs: false });
		expect(readFileSync(at("docs/article.mp4"))).toEqual(VIDEO);
		expect(parts()).toEqual([]);
	});

	test("stopped while its bytes are written, leaves neither the file nor its part", async () => {
		const held = holdVideoWrite();
		const controller = new AbortController();
		const uploaded = upload(controller.signal);
		await held.reached;

		controller.abort();
		held.release();

		await expect(uploaded).rejects.toMatchObject({ name: "AbortError" });
		expect(existsSync(at("docs/article.mp4"))).toBe(false);
		expect(parts()).toEqual([]);
	});

	test("stopped once its bytes are written, before it is moved into place, leaves neither the file nor its part", async () => {
		const controller = new AbortController();
		const write = DiskFileProvider.prototype.write;
		jest.spyOn(DiskFileProvider.prototype, "write").mockImplementation(async function (
			this: DiskFileProvider,
			...args
		) {
			await write.apply(this, args);
			if (args[1] === VIDEO) controller.abort();
		});

		await expect(upload(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
		expect(existsSync(at("docs/article.mp4"))).toBe(false);
		expect(parts()).toEqual([]);
	});

	test("of the name another save took while its bytes were written gets a free name, and both files stay", async () => {
		const held = holdVideoWrite();
		const first = upload();
		await held.reached;
		const other = Buffer.from("another video of the same name");

		expect(await upload(undefined, other)).toEqual({ path: "./article.mp4", lfs: false });
		held.release();

		const { path } = await first;
		expect(path).not.toBe("./article.mp4");
		expect(readFileSync(at("docs/article.mp4"))).toEqual(other);
		expect(readFileSync(at(`docs/${path.slice(2)}`))).toEqual(VIDEO);
	});

	test("lands next to the article where the article was moved during the write", async () => {
		const held = holdVideoWrite();
		const uploaded = upload();
		await held.reached;

		await saveArticle();
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath(new Path("docs/article.md"));
		const to = { path: new Path("docs/moved/article.md"), storageId: article.ref.storageId };
		await catalog.moveItem(article.ref, to, app.resourceUpdaterFactory.withContext(ctx()));
		held.release();

		expect(await uploaded).toEqual({ path: "./article.mp4", lfs: false });
		expect(readFileSync(at("docs/moved/article.mp4"))).toEqual(VIDEO);
		expect(existsSync(at("docs/article.mp4"))).toBe(false);
	});

	test("lands in the folder of a section renamed during the write", async () => {
		const held = holdVideoWrite();
		const uploaded = upload(undefined, VIDEO, "docs/moved/_index.md", "moved.mp4");
		await held.reached;

		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const section = catalog.findItemByItemPath(new Path("docs/moved/_index.md"));
		const props = { ...section.props, fileName: "renamed" } as UpdateItemProps;
		await catalog.updateItemProps(section, props, app.resourceUpdaterFactory.withContext(ctx()));
		held.release();

		expect(await uploaded).toEqual({ path: "./moved.mp4", lfs: false });
		expect(readFileSync(at("docs/renamed/moved.mp4"))).toEqual(VIDEO);
		expect(existsSync(at("docs/moved"))).toBe(false);
	});

	test("of the same name saved by two articles of one folder at once keeps both files", async () => {
		let release: () => void;
		let reach: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const reached = new Promise<void>((resolve) => (reach = resolve));
		const move = DiskFileProvider.prototype.move;
		let holding = false;
		jest.spyOn(DiskFileProvider.prototype, "move").mockImplementation(async function (
			this: DiskFileProvider,
			...args
		) {
			if (args[1].value === "docs/clip.mp4" && !holding) {
				holding = true;
				reach();
				await released;
			}
			return move.apply(this, args);
		});
		const other = Buffer.from("the sibling's video");

		const first = upload(undefined, VIDEO, "docs/article.md", "clip.mp4");
		await reached;
		const second = upload(undefined, other, "docs/sibling.md", "clip.mp4");
		// Room for the second save to pick its name and move while the first one's move is held.
		await new Promise((resolve) => setTimeout(resolve, 100));
		release();

		const paths = [(await first).path, (await second).path];
		expect(new Set(paths).size).toBe(2);
		const contents = paths.map((path) => readFileSync(at(`docs/${path.slice(2)}`)).toString());
		expect(contents.sort()).toEqual([other.toString(), VIDEO.toString()].sort());
	});

	test("is written though the article's parse is dropped right after it is opened", async () => {
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		const article = catalog.findItemByItemPath<Article>(new Path("docs/article.md"));
		jest.spyOn(article.parsedContent, "read").mockImplementation(async (read) => read(null));

		expect(await upload()).toEqual({ path: "./article.mp4", lfs: false });
		expect(readFileSync(at("docs/article.mp4"))).toEqual(VIDEO);
	});

	test("failing after it is moved into place reports that failure and leaves the file where it was put", async () => {
		const failure = new Error("the hash could not be dropped");
		jest.spyOn(app.hashes, "deleteHash").mockImplementation(() => {
			throw failure;
		});
		const deleted = jest.spyOn(DiskFileProvider.prototype, "delete");

		await expect(upload()).rejects.toBe(failure);
		expect(readFileSync(at("docs/article.mp4"))).toEqual(VIDEO);
		expect(parts()).toEqual([]);
		expect(deleted).not.toHaveBeenCalled();
	});

	describe("past the attachment limit", () => {
		const BYTES = Buffer.from("a file past the limit");

		/** Says it is that long without the memory; the write below puts down only the bytes it has. */
		const overLimit = () => {
			const data = Buffer.from(BYTES);
			Object.defineProperty(data, "length", { value: MAX_FILE_SIZE + 1 });
			return data;
		};

		beforeEach(() => {
			const write = DiskFileProvider.prototype.write;
			jest.spyOn(DiskFileProvider.prototype, "write").mockImplementation(function (
				this: DiskFileProvider,
				path,
				data,
				...rest
			) {
				const bytes = Buffer.isBuffer(data) && data.length > MAX_FILE_SIZE ? BYTES : data;
				return write.call(this, path, bytes, ...rest);
			});
		});

		const refused = { props: { messageTemplate: { key: "article.error.resource-too-large.desc" } } };

		test("is saved outside the web app when it is a video", async () => {
			await expect(upload(undefined, overLimit())).resolves.toMatchObject({ path: "./article.mp4" });
			expect(readFileSync(at("docs/article.mp4"))).toEqual(BYTES);
		});

		test("is turned away when it is not a video", async () => {
			await expect(upload(undefined, overLimit(), "docs/article.md", "article.pdf")).rejects.toMatchObject(
				refused,
			);
		});
	});
});
