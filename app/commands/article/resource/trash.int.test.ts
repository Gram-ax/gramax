import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { TrashRecordMeta } from "@core/Resource/AppTrash";
import fs from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "trash_tests");
process.env.USER_DATA_PATH = resolve(__dirname, "trash_tests_data");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));
const dataFp = new DiskFileProvider(p(process.env.USER_DATA_PATH));

let app: Application;
let commands: ReturnType<typeof createCommands>;
let ctx: Context;

const read = (path: string) => fs.readFileSync(resolve(process.env.ROOT_PATH, path), "utf8");
const exists = (path: string) => fs.existsSync(resolve(process.env.ROOT_PATH, path));

const trashedPaths = (): string[] => {
	const dir = resolve(process.env.USER_DATA_PATH, ".storage/trash");
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.map((id) => JSON.parse(fs.readFileSync(resolve(dir, id, "meta.json"), "utf8")) as TrashRecordMeta)
		.map((meta) => `${meta.catalogName}:${meta.path}`)
		.sort();
};

const remove = (src: string, articlePath = "notes/article.md") =>
	commands.article.resource.removeResource.do({
		ctx,
		src: p(src),
		articlePath: p(articlePath),
		catalogName: "notes",
		providerType: undefined,
	});

const restore = (src: string) =>
	commands.article.resource.restore.do({
		ctx,
		src: p(src),
		articlePath: p("notes/article.md"),
		catalogName: "notes",
		providerType: undefined,
	});

describe("Trash of deleted files", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: Notes\n");
		await dfp.write(
			p("notes/article.md"),
			"---\ntitle: Article\n---\n\n![](./article.png)\n\n[report](./report.pdf)\n",
		);
		await dfp.write(p("notes/article.png"), "png");
		await dfp.write(p("notes/report.pdf"), "pdf");
		await dfp.write(p("notes/section/_index.md"), "---\ntitle: Section\n---\n\n![](./child.png)\n");
		await dfp.write(p("notes/section/inner.md"), "---\ntitle: Inner\n---\n\n![](../shared.png)\n");
		await dfp.write(p("notes/shared.png"), "shared");
		await dfp.write(p("notes/outer.md"), "---\ntitle: Outer\n---\n\n![](../outside.png)\n");
		await dfp.write(p("outside.png"), "outside");
		await dfp.write(p("notes/section/child.png"), "child");
		await dfp.write(p("notes/section/sub/deep.svg"), "svg");
		await dfp.write(p("notes/other/source.md"), "---\ntitle: Source\n---\n\n![](./article.png)\n");
		await dfp.write(p("notes/other/article.png"), "other");

		delete global.app;
		delete global.commands;
		delete global.config;
		// Jest runs as "docportal", which AppConfig treats as read-only; the editor this covers is not.
		getConfig().isReadOnly = false;
		app = await getApp();
		commands = createCommands(app);
		ctx = await app.contextFactory.fromWeb({ language: "ru" });
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("a deleted file goes to the trash and comes back to its place", async () => {
		await remove("./article.png");

		expect(exists("notes/article.png")).toBe(false);
		expect(trashedPaths()).toEqual(["notes:article.png"]);

		expect(await restore("./article.png")).toEqual({ restored: true });
		expect(read("notes/article.png")).toBe("png");
	});

	test("a file that took the place meanwhile is left alone", async () => {
		await remove("./article.png");
		await dfp.write(p("notes/article.png"), "newcomer");

		expect(await restore("./article.png")).toEqual({ restored: false });
		expect(read("notes/article.png")).toBe("newcomer");
	});

	test("a file never deleted restores nothing", async () => {
		expect(await restore("./never.png")).toEqual({ restored: false });
		expect(exists("notes/never.png")).toBe(false);
	});

	test("a pasted file keeps off the name of a deleted one, and undo brings that one back", async () => {
		await remove("./article.png");

		const { paths } = await commands.article.resource.copy.do({
			ctx,
			source: { catalogName: "notes", articlePath: "notes/other/source.md" },
			moment: {},
			paths: ["./article.png"],
			openApi: [],
			catalogName: "notes",
			articlePath: p("notes/article.md"),
			providerType: undefined,
		});

		expect(paths[0]).not.toBe("./article.png");
		expect(read(`notes/${paths[0]}`)).toBe("other");
		expect(await restore("./article.png")).toEqual({ restored: true });
		expect(read("notes/article.png")).toBe("png");
	});

	test("a cut file pasted next to its old place takes its own name back", async () => {
		const copiedAt = Date.now();
		await remove("./article.png");

		const { paths } = await commands.article.resource.copy.do({
			ctx,
			source: { catalogName: "notes", articlePath: "notes/article.md" },
			moment: { copiedAt },
			paths: ["./article.png"],
			openApi: [],
			catalogName: "notes",
			articlePath: p("notes/outer.md"),
			providerType: undefined,
		});

		expect(paths[0]).toBe("./article.png");
		expect(read("notes/article.png")).toBe("png");
	});

	test("a paste of several files into one folder reads the names the trash keeps there once", async () => {
		await remove("./report.pdf");
		const namesIn = jest.spyOn(app.appTrash, "namesIn");

		const { paths } = await commands.article.resource.copy.do({
			ctx,
			source: { catalogName: "notes", articlePath: "notes/article.md" },
			moment: {},
			paths: ["./article.png", "./shared.png"],
			openApi: [],
			catalogName: "notes",
			articlePath: p("notes/outer.md"),
			providerType: undefined,
		});

		expect(paths).toEqual(["./article-2.png", "./shared-2.png"]);
		expect(namesIn).toHaveBeenCalledTimes(1);
	});

	test("an undo of a link spelled `My%20File.png` brings back `My File.png`, not a file named with %20", async () => {
		await dfp.write(p("notes/space.md"), "---\ntitle: Space\n---\n\n![](./My%20File.png)\n");
		await dfp.write(p("notes/My File.png"), "space");
		await remove("./My%20File.png", "notes/space.md");
		expect(exists("notes/My File.png")).toBe(false);

		const { restored } = await commands.article.resource.restore.do({
			ctx,
			src: p("./My%20File.png"),
			articlePath: p("notes/space.md"),
			catalogName: "notes",
			providerType: undefined,
		});

		expect(restored).toBe(true);
		expect(read("notes/My File.png")).toBe("space");
		expect(exists("notes/My%20File.png")).toBe(false);
	});

	test("a paste after an undo takes the file as it is now, not as it was deleted", async () => {
		const copiedAt = Date.now();
		await remove("./article.png");
		await restore("./article.png");
		await dfp.write(p("notes/article.png"), "edited");

		const { paths } = await commands.article.resource.copy.do({
			ctx,
			source: { catalogName: "notes", articlePath: "notes/article.md" },
			moment: { copiedAt },
			paths: ["./article.png"],
			openApi: [],
			catalogName: "notes",
			articlePath: p("notes/other/source.md"),
			providerType: undefined,
		});

		expect(read(`notes/other/${paths[0]}`)).toBe("edited");
	});

	test("a deleted article leaves its files in the trash", async () => {
		await commands.item.remove.do({
			ctx,
			catalogName: "notes",
			paths: [p("notes/article.md")],
			currentArticlePath: p("notes/article.md"),
		});

		expect(exists("notes/article.png")).toBe(false);
		expect(trashedPaths()).toEqual(["notes:article.png", "notes:report.pdf"]);
	});

	test("a deleted section leaves every file of its folder in the trash", async () => {
		await commands.item.remove.do({
			ctx,
			catalogName: "notes",
			paths: [p("notes/section/_index.md")],
			currentArticlePath: p("notes/article.md"),
		});

		expect(exists("notes/section")).toBe(false);
		expect(trashedPaths()).toEqual(["notes:section/child.png", "notes:section/sub/deep.svg"]);
		// Outside the section's folder: not its own, so not erased with it.
		expect(read("notes/shared.png")).toBe("shared");
	});

	test("a file outside the catalog is not the article's own and stays", async () => {
		await remove("../outside.png", "notes/outer.md");

		expect(trashedPaths()).toEqual([]);
		expect(exists("outside.png")).toBe(true);
	});

	test("an article referring to a file outside the catalog can still be deleted", async () => {
		await commands.item.remove.do({
			ctx,
			catalogName: "notes",
			paths: [p("notes/outer.md")],
			currentArticlePath: p("notes/article.md"),
		});

		expect(exists("notes/outer.md")).toBe(false);
	});
});
