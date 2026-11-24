import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import fs from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "copy_tests");
process.env.USER_DATA_PATH = resolve(__dirname, "copy_tests_data");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));
const dataFp = new DiskFileProvider(p(process.env.USER_DATA_PATH));

const LFS_POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 12345\n`;

let app: Application;
let commands: ReturnType<typeof createCommands>;
let ctx: Context;

const read = (path: string) => fs.readFileSync(resolve(process.env.ROOT_PATH, path), "utf8");

const source = { catalogName: "notes", articlePath: "notes/a/source.md" };

const copy = async (
	paths: string[],
	copiedAt: number | undefined,
	openApi: string[] = [],
	target = "notes/b/target.md",
	copyId?: string,
) =>
	(
		await commands.article.resource.copy.do({
			ctx,
			source,
			moment: { copiedAt, copyId },
			paths,
			openApi,
			catalogName: "notes",
			articlePath: p(target),
			providerType: undefined,
		})
	).paths;

/** What copy sends in the background, then paste with the same id. */
const copyAfterRemembering = async (paths: string[], openApi: string[] = []) => {
	const copiedAt = Date.now();
	const copyId = `${copiedAt}-test`;
	await commands.article.resource.remember.do({ ctx, copyId, source, paths, openApi });
	return (moveFiles: () => Promise<void>) =>
		moveFiles().then(() => copy(paths, copiedAt, openApi, "notes/b/target.md", copyId));
};

const remove = (src: string) =>
	commands.article.resource.removeResource.do({
		ctx,
		src: p(src),
		articlePath: p(source.articlePath),
		catalogName: "notes",
		providerType: undefined,
	});

describe("article/resource/copy", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: Notes\n");
		await dfp.write(
			p("notes/a/source.md"),
			"---\ntitle: Source\n---\n\n![](./pic.png)\n\n![](../shared/logo.png)\n\n![](./kept.png)\n",
		);
		await dfp.write(p("notes/a/pic.png"), "pic");
		await dfp.write(p("notes/a/kept.png"), "kept");
		await dfp.write(p("notes/a/neighbour.md"), "---\ntitle: Neighbour\n---\n\n![](./kept.png)\n");
		await dfp.write(p("notes/a/lfs.png"), LFS_POINTER);
		await dfp.write(p("notes/shared/logo.png"), "logo");
		await dfp.write(p("notes/b/target.md"), "---\ntitle: Target\n---\n\ntext\n");
		await dfp.write(p("notes/a/api.yaml"), "openapi: 3.0.0\nuser:\n  $ref: ./schemas/user.yaml\n");
		await dfp.write(p("notes/a/schemas/user.yaml"), "type: object\ncommon:\n  $ref: ./common.yaml#/Id\n");
		await dfp.write(p("notes/a/schemas/common.yaml"), "Id:\n  type: string\n");
		await dfp.write(p("notes/a/remote.yaml"), "openapi: 3.0.0\npet:\n  $ref: https://example.com/pet.yaml\n");
		await dfp.write(p("notes/a/escaping.yaml"), "openapi: 3.0.0\nshared:\n  $ref: ../shared/logo.png\n");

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

	test("copies the files next to the target article under their own names", async () => {
		expect(await copy(["./pic.png", "../shared/logo.png"], Date.now())).toEqual(["./pic.png", "./logo.png"]);
		expect(read("notes/b/pic.png")).toBe("pic");
		expect(read("notes/b/logo.png")).toBe("logo");
		expect(read("notes/a/pic.png")).toBe("pic");
	});

	test("gives a copy a free name when its own is taken", async () => {
		await dfp.write(p("notes/b/pic.png"), "other");

		const [copied] = await copy(["./pic.png"], Date.now());

		expect(copied).not.toBe("./pic.png");
		expect(read(`notes/b/${copied}`)).toBe("pic");
		expect(read("notes/b/pic.png")).toBe("other");
	});

	test("takes a file deleted after copying from the trash, not the newcomer that took its name", async () => {
		const copiedAt = Date.now();
		await remove("./pic.png");
		await dfp.write(p("notes/a/pic.png"), "newcomer");

		const [copied] = await copy(["./pic.png"], copiedAt);

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});

	test("does not take a file deleted before copying", async () => {
		await remove("./pic.png");

		expect(await copy(["./pic.png"], Date.now() + 1)).toEqual([null]);
	});

	test("finds the files of a source article deleted since copying", async () => {
		const copiedAt = Date.now();
		await commands.item.remove.do({
			ctx,
			catalogName: "notes",
			paths: [p("notes/a/source.md")],
			currentArticlePath: p("notes/b/target.md"),
		});

		const [copied] = await copy(["./pic.png"], copiedAt);

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});

	test("reads only the disk for a clipboard that does not say when it was copied", async () => {
		await remove("./pic.png");
		await dfp.write(p("notes/a/pic.png"), "newcomer");

		const [copied] = await copy(["./pic.png"], undefined);

		expect(read(`notes/b/${copied}`)).toBe("newcomer");
	});

	test.each([
		["a missing file", "./nothing.png"],
		["a path out of the catalog", "../../../outside.png"],
		["an LFS object never pulled", "./lfs.png"],
	])("answers not found for %s", async (_, path) => {
		expect(await copy([path], Date.now())).toEqual([null]);
	});

	test("copies an OpenAPI spec with every file its local $refs reach into a folder of its own", async () => {
		expect(await copy(["./api.yaml"], Date.now(), ["./api.yaml"])).toEqual(["./api/api.yaml"]);
		expect(read("notes/b/api/schemas/user.yaml")).toContain("./common.yaml");
		expect(read("notes/b/api/schemas/common.yaml")).toContain("Id:");

		expect(await copy(["./api.yaml"], Date.now(), ["./api.yaml"])).toEqual(["./api-2/api.yaml"]);
		expect(read("notes/b/api/api.yaml")).toContain("openapi");
	});

	test("takes a file of the spec deleted since copying from the trash", async () => {
		const copiedAt = Date.now();
		await remove("./schemas/user.yaml");

		await copy(["./api.yaml"], copiedAt, ["./api.yaml"]);

		expect(read("notes/b/api/schemas/user.yaml")).toContain("./common.yaml");
	});

	test.each([
		["one of its files is missing", "./schemas/common.yaml"],
		["a $ref leaves its folder", null],
	])("does not copy a spec when %s", async (_, removed) => {
		if (removed) await dfp.delete(p(`notes/a/${removed.slice(2)}`));
		const root = removed ? "./api.yaml" : "./escaping.yaml";

		expect(await copy([root], Date.now(), [root])).toEqual([null]);
	});

	test("copies a spec whose remote $ref stays remote", async () => {
		expect(await copy(["./remote.yaml"], Date.now(), ["./remote.yaml"])).toEqual(["./remote/remote.yaml"]);
	});

	test("finds a file that moved with its section since copying by its bytes", async () => {
		const paste = await copyAfterRemembering(["./pic.png"]);

		const [copied] = await paste(() => dfp.move(p("notes/a"), p("notes/moved")));

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});

	test("finds a moved file under another name by its bytes", async () => {
		const paste = await copyAfterRemembering(["./pic.png"]);

		const [copied] = await paste(() => dfp.move(p("notes/a/pic.png"), p("notes/shared/photo.png")));

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});

	test("does not take a moved file changed since copying for the copied one", async () => {
		const paste = await copyAfterRemembering(["./pic.png"]);

		const pasted = await paste(async () => {
			await dfp.move(p("notes/a/pic.png"), p("notes/shared/pic.png"));
			await dfp.write(p("notes/shared/pic.png"), "pix");
		});

		expect(pasted).toEqual([null]);
	});

	test("does not look for a moved file when the clipboard remembers nothing of it", async () => {
		await dfp.move(p("notes/a/pic.png"), p("notes/shared/pic.png"));

		expect(await copy(["./pic.png"], Date.now(), [], "notes/b/target.md", `${Date.now()}-unknown`)).toEqual([null]);
	});

	test("finds every file of a spec that moved since copying", async () => {
		const paste = await copyAfterRemembering(["./api.yaml"], ["./api.yaml"]);

		const pasted = await paste(() => dfp.move(p("notes/a"), p("notes/moved")));

		expect(pasted).toEqual(["./api/api.yaml"]);
		expect(read("notes/b/api/schemas/common.yaml")).toContain("Id:");
	});

	test("reads off disk a file of a deleted source that stayed for its neighbour", async () => {
		const copiedAt = Date.now();
		await commands.item.remove.do({
			ctx,
			catalogName: "notes",
			paths: [p("notes/a/source.md")],
			currentArticlePath: p("notes/b/target.md"),
		});

		const [copied] = await copy(["./kept.png"], copiedAt);

		expect(read(`notes/b/${copied}`)).toBe("kept");
	});

	test("takes the file from the trash when it is deleted and replaced while the paste reads the disk", async () => {
		const copiedAt = Date.now();
		const trash = app.appTrash;
		const deletedSince = trash.deletedSince.bind(trash);
		let replaced = false;
		trash.deletedSince = async (...args) => {
			const answer = await deletedSince(...args);
			if (replaced) return answer;
			replaced = true;
			// Another tab, between the trash check and the read of the disk.
			await remove("./pic.png");
			await dfp.write(p("notes/a/pic.png"), "newcomer");
			return answer;
		};

		const [copied] = await copy(["./pic.png"], copiedAt);

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});

	test("copies an empty file as a file", async () => {
		await dfp.write(p("notes/a/empty.txt"), "");

		const [copied] = await copy(["./empty.txt"], Date.now());

		expect(copied).toBe("./empty.txt");
		expect(read("notes/b/empty.txt")).toBe("");
	});

	test("finds a moved file past one of the same size that cannot be read", async () => {
		const paste = await copyAfterRemembering(["./pic.png"]);
		const locked = resolve(process.env.ROOT_PATH, "notes/locked/pic.png");

		const [copied] = await paste(async () => {
			await dfp.write(p("notes/locked/pic.png"), "xyz");
			fs.chmodSync(locked, 0o000);
			await dfp.move(p("notes/a/pic.png"), p("notes/shared/photo.png"));
		});
		fs.chmodSync(locked, 0o644);

		expect(read(`notes/b/${copied}`)).toBe("pic");
	});
});
