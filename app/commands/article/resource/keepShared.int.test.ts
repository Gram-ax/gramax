import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import fs from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "keep_shared_tests");
process.env.USER_DATA_PATH = resolve(__dirname, "keep_shared_tests_data");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));
const dataFp = new DiskFileProvider(p(process.env.USER_DATA_PATH));

let app: Application;
let commands: ReturnType<typeof createCommands>;
let ctx: Context;

const exists = (path: string) => fs.existsSync(resolve(process.env.ROOT_PATH, path));
const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

const remove = (src: string, articlePath: string) =>
	commands.article.resource.removeResource.do({
		ctx,
		src: p(src),
		articlePath: p(articlePath),
		catalogName: "notes",
		providerType: undefined,
	});

const open = async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	// Jest runs as "docportal", which AppConfig treats as read-only; the editor this covers is not.
	getConfig().isReadOnly = false;
	app = await getApp();
	commands = createCommands(app);
	ctx = await app.contextFactory.fromWeb({ language: "ru" });
};

describe("Deleting an element keeps a file that serves someone else", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: Notes\n");
		await dfp.write(p("notes/a/a.md"), article("A", "![](./pic.png)\n\n![](./own.png)"));
		await dfp.write(p("notes/a/pic.png"), "pic");
		await dfp.write(p("notes/a/own.png"), "own");
		await dfp.write(p("notes/b/b.md"), article("B", "![](../a/pic.png)"));
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("a file of another article's folder is not deleted from here", async () => {
		await open();

		await remove("../a/pic.png", "notes/b/b.md");
		expect(exists("notes/a/pic.png")).toBe(true);
	});

	test("a file another article uses stays when its own article lets it go", async () => {
		await open();

		await remove("./pic.png", "notes/a/a.md");
		expect(exists("notes/a/pic.png")).toBe(true);
	});

	test("a file nobody else uses goes to the trash", async () => {
		await open();

		await remove("./own.png", "notes/a/a.md");
		expect(exists("notes/a/own.png")).toBe(false);
	});

	test("a template that uses the file keeps it too", async () => {
		await dfp.write(p("notes/.gramax/templates/t1.md"), article("T", "![](../../a/own.png)"));
		await open();

		await remove("./own.png", "notes/a/a.md");
		expect(exists("notes/a/own.png")).toBe(true);
	});

	test("the file stays when an article naming it cannot be read", async () => {
		// Abbreviation markdown yields an unsupported token: the parser throws, as on a broken article.
		await dfp.write(p("notes/c.md"), "*[HTML]: Hyper Text Markup Language\n\nHTML and own.png\n");
		await open();

		await remove("./own.png", "notes/a/a.md");
		expect(exists("notes/a/own.png")).toBe(true);
	});

	test("deleting a template keeps the files others use and trashes its own", async () => {
		await dfp.write(p("notes/.gramax/templates/t1.md"), article("T", "![](../../a/own.png)\n\n![](./mine.png)"));
		await dfp.write(p("notes/.gramax/templates/mine.png"), "mine");
		await open();

		await commands.article.provider.remove.do({ ctx, catalogName: "notes", id: "t1", type: "template" });

		expect(exists("notes/a/own.png")).toBe(true);
		expect(exists("notes/.gramax/templates/mine.png")).toBe(false);
	});

	test("a link to the article's own folder never deletes the folder", async () => {
		await open();

		await remove("./", "notes/a/a.md");
		expect(exists("notes/a/a.md")).toBe(true);
	});
});
