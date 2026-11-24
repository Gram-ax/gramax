import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import fs from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "remove_files_tests");
process.env.USER_DATA_PATH = resolve(__dirname, "remove_files_tests_data");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));
const dataFp = new DiskFileProvider(p(process.env.USER_DATA_PATH));

let app: Application;
let commands: ReturnType<typeof createCommands>;
let ctx: Context;

const read = (path: string) => fs.readFileSync(resolve(process.env.ROOT_PATH, path), "utf8");
const exists = (path: string) => fs.existsSync(resolve(process.env.ROOT_PATH, path));
const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

const removeItem = (path: string) =>
	commands.item.remove.do({ ctx, catalogName: "notes", paths: [p(path)], currentArticlePath: p("notes/z.md") });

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

describe("Deleting an article or a section keeps the files others use", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: Notes\n");
		await dfp.write(
			p("notes/a/a.md"),
			article("A", "![](./pic.png)\n\n![](./solo.png)\n\n![](./near.png)\n\n![](../shared/x.png)"),
		);
		await dfp.write(p("notes/a/pic.png"), "pic");
		await dfp.write(p("notes/a/solo.png"), "solo");
		await dfp.write(p("notes/a/near.png"), "near");
		await dfp.write(p("notes/a/sibling.md"), article("Sibling", "![](./near.png)"));
		await dfp.write(p("notes/b/b.md"), article("B", "![](../a/pic.png)"));
		await dfp.write(p("notes/c/c.md"), article("C", "![](../a/pic.png)"));
		await dfp.write(p("notes/sec/_index.md"), article("Section", "![](./inner.png)"));
		await dfp.write(p("notes/sec/inner.png"), "inner");
		await dfp.write(p("notes/sec/deep/kept.png"), "kept");
		await dfp.write(p("notes/out.md"), article("Out", "![](./sec/deep/kept.png)"));
		await dfp.write(p("notes/z.md"), article("Z", "![](./sec/deep/kept.png)"));
		await dfp.write(p("notes/shared/x.png"), "x");
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("a file others use moves to the first of them in the tree, and both point at it", async () => {
		await open();

		const { movedFiles } = await removeItem("notes/a/a.md");

		expect(movedFiles).toEqual([{ name: "pic.png", article: "B" }]);
		expect(read("notes/b/pic.png")).toBe("pic");
		expect(read("notes/b/b.md")).toContain("![](./pic.png)");
		expect(read("notes/c/c.md")).toContain("![](../b/pic.png)");
		expect(exists("notes/a/pic.png")).toBe(false);
	});

	test("a file nobody else uses goes to the trash; one used next door stays put", async () => {
		await open();

		const { movedFiles } = await removeItem("notes/a/a.md");

		expect(exists("notes/a/solo.png")).toBe(false);
		expect(exists("notes/a/near.png")).toBe(true);
		expect(movedFiles.map((file) => file.name)).not.toContain("near.png");
	});

	test("a section's file used outside it moves there before the folder goes", async () => {
		await open();

		const { movedFiles } = await removeItem("notes/sec/_index.md");

		expect(movedFiles).toEqual([{ name: "kept.png", article: "Out" }]);
		expect(read("notes/kept.png")).toBe("kept");
		expect(read("notes/out.md")).toContain("![](./kept.png)");
		expect(exists("notes/sec")).toBe(false);
	});

	test("files stay when an article naming them cannot be read, and the check says which", async () => {
		// Abbreviation markdown yields an unsupported token: the parser throws, as on a broken article.
		await dfp.write(p("notes/broken.md"), "*[HTML]: Hyper Text Markup Language\n\nHTML and solo.png\n");
		await open();

		const { unreadable } = await commands.item.checkFiles.do({
			ctx,
			catalogName: "notes",
			path: p("notes/a/a.md"),
		});
		expect(unreadable).toEqual(["broken"]);

		await removeItem("notes/a/a.md");
		expect(exists("notes/a/a.md")).toBe(false);
		// Only the file the broken article names is unknown; the one with known users still moves.
		expect(read("notes/a/solo.png")).toBe("solo");
		expect(read("notes/b/pic.png")).toBe("pic");
	});

	test("an empty picture link, naming the article's own folder, neither stops the delete nor takes the folder", async () => {
		await dfp.write(p("notes/e/e.md"), article("E", "![](./)\n\n![](./own.png)"));
		await dfp.write(p("notes/e/own.png"), "own");
		await dfp.write(p("notes/e/other.md"), article("Other", "text"));
		await open();

		await removeItem("notes/e/e.md");

		expect(exists("notes/e/e.md")).toBe(false);
		expect(exists("notes/e/own.png")).toBe(false);
		expect(exists("notes/e/other.md")).toBe(true);
	});

	test("a file a link names by another spelling (`%20`, a decomposed letter) is still used, and moves", async () => {
		await dfp.write(p("notes/sp/_index.md"), article("Sp", "![](./My File.png)\n\n![](./ёлка.png)"));
		await dfp.write(p("notes/sp/My File.png"), "space");
		await dfp.write(p("notes/sp/ёлка.png".normalize("NFD")), "nfd");
		await dfp.write(p("notes/user.md"), article("User", "![](./sp/My%20File.png)\n\n![](./sp/ёлка.png)"));
		await open();

		await removeItem("notes/sp/_index.md");

		expect(read("notes/My File.png")).toBe("space");
		expect(read("notes/user.md")).toContain("My");
		expect(read("notes/user.md")).not.toContain("./sp/");
	});

	test("a file outside the article's folder is not its own and stays", async () => {
		await open();

		await removeItem("notes/a/a.md");

		expect(read("notes/shared/x.png")).toBe("x");
	});

	test("a file its user already reaches where it lies does not move", async () => {
		await open();

		const { movedFiles } = await removeItem("notes/z.md");

		expect(movedFiles).toEqual([]);
		expect(read("notes/sec/deep/kept.png")).toBe("kept");
	});

	test("a section with an unreadable mention still moves the files it knows are used, the rest goes", async () => {
		await dfp.write(p("notes/sec/other.png"), "other");
		await dfp.write(p("notes/broken.md"), "*[HTML]: Hyper Text Markup Language\n\nHTML and other.png\n");
		await open();

		const { movedFiles } = await removeItem("notes/sec/_index.md");

		expect(movedFiles).toEqual([{ name: "kept.png", article: "Out" }]);
		expect(read("notes/kept.png")).toBe("kept");
		expect(exists("notes/sec")).toBe(false);
	});

	test("a template can be the one a file moves to", async () => {
		await dfp.write(p("notes/.gramax/templates/t1.md"), article("Template", "![](../../a/solo.png)"));
		await open();

		const { movedFiles } = await removeItem("notes/a/a.md");

		expect(movedFiles).toContainEqual({ name: "solo.png", article: "Template" });
		expect(read("notes/.gramax/templates/solo.png")).toBe("solo");
		expect(read("notes/.gramax/templates/t1.md")).toContain("![](./solo.png)");
	});

	test("a read-only group is refused before any of its files is touched", async () => {
		await open();
		const catalog = await app.wm.current().getCatalog("notes", ctx);
		catalog.behavior.readOnlyTopCategories = true;

		await expect(removeItem("notes/sec/_index.md")).rejects.toThrow();

		expect(read("notes/sec/deep/kept.png")).toBe("kept");
		expect(read("notes/out.md")).toContain("![](./sec/deep/kept.png)");
	});

	test("an OpenAPI spec moves with the files its $refs reach", async () => {
		await dfp.write(p("notes/api/_index.md"), article("API", '<openapi src="./spec/spec.yaml"/>'));
		await dfp.write(p("notes/api/spec/spec.yaml"), "openapi: 3.0.0\nuser:\n  $ref: ./common.yaml\n");
		await dfp.write(p("notes/api/spec/common.yaml"), "type: object\n");
		await dfp.write(p("notes/reader.md"), article("Reader", '<openapi src="./api/spec/spec.yaml"/>'));
		await open();

		await removeItem("notes/api/_index.md");

		expect(read("notes/spec/common.yaml")).toBe("type: object\n");
		expect(read("notes/spec/spec.yaml")).toContain("./common.yaml");
		expect(read("notes/reader.md")).toContain("./spec/spec.yaml");
		// The part goes with its spec, not as a move of its own.
		expect(exists("notes/common.yaml")).toBe(false);
	});

	test("a spec whose $ref leaves its folder stays where it is when its section goes, with the files it reaches", async () => {
		await dfp.write(p("notes/api/_index.md"), article("API", '<openapi src="./spec/spec.yaml"/>'));
		await dfp.write(
			p("notes/api/spec/spec.yaml"),
			"openapi: 3.0.0\nuser:\n  $ref: ./parts/user.yaml\nid:\n  $ref: ../../shared/id.yaml\n",
		);
		await dfp.write(p("notes/api/spec/parts/user.yaml"), "type: object\n");
		await dfp.write(p("notes/shared/id.yaml"), "type: string\n");
		await dfp.write(p("notes/reader.md"), article("Reader", '<openapi src="./api/spec/spec.yaml"/>'));
		await open();

		await removeItem("notes/api/_index.md");

		expect(exists("notes/api/_index.md")).toBe(false);
		expect(read("notes/api/spec/spec.yaml")).toContain("../../shared/id.yaml");
		expect(read("notes/api/spec/parts/user.yaml")).toBe("type: object\n");
		expect(read("notes/shared/id.yaml")).toBe("type: string\n");
		expect(read("notes/reader.md")).toContain("./api/spec/spec.yaml");
		expect(exists("notes/spec.yaml")).toBe(false);
	});

	test("a spec whose $ref leaves its folder stays where it is when its article goes", async () => {
		await dfp.write(p("notes/specs/v1/owner.md"), article("Owner", '<openapi src="./spec.yaml"/>'));
		await dfp.write(p("notes/specs/v1/spec.yaml"), "openapi: 3.0.0\nid:\n  $ref: ../../shared/id.yaml\n");
		await dfp.write(p("notes/shared/id.yaml"), "type: string\n");
		await dfp.write(p("notes/other/reader.md"), article("Reader", '<openapi src="../specs/v1/spec.yaml"/>'));
		await open();

		await removeItem("notes/specs/v1/owner.md");

		expect(read("notes/specs/v1/spec.yaml")).toContain("../../shared/id.yaml");
		expect(read("notes/other/reader.md")).toContain("../specs/v1/spec.yaml");
		expect(exists("notes/other/spec.yaml")).toBe(false);
	});

	test("a file another spec reaches by $ref stays, though no article names it", async () => {
		const spec = (name: string) => `openapi: 3.0.0\ninfo:\n  title: ${name}\nuser:\n  $ref: ./common.yaml\n`;
		await dfp.write(p("notes/specs/one.md"), article("One", '<openapi src="./one.yaml"/>'));
		await dfp.write(p("notes/specs/one.yaml"), spec("one"));
		await dfp.write(p("notes/specs/two.md"), article("Two", '<openapi src="./two.yaml"/>'));
		await dfp.write(p("notes/specs/two.yaml"), spec("two"));
		await dfp.write(p("notes/specs/common.yaml"), "type: object\n");
		await open();

		await removeItem("notes/specs/one.md");

		expect(exists("notes/specs/one.yaml")).toBe(false);
		expect(read("notes/specs/common.yaml")).toBe("type: object\n");
	});

	test("a file named with Markdown escapes in another article stays", async () => {
		await dfp.write(p("notes/esc/one.md"), article("One", "![](./pic\\(1\\).png)"));
		await dfp.write(p("notes/esc/two.md"), article("Two", "![](./pic\\(1\\).png)"));
		await dfp.write(p("notes/esc/pic(1).png"), "pic");
		await open();

		await removeItem("notes/esc/one.md");

		expect(read("notes/esc/pic(1).png")).toBe("pic");
	});

	test.each([
		["a&amp;b.png", "a&b.png"],
		["pic&lpar;1&rpar;.png", "pic(1).png"],
		["pic&#65;.png", "picA.png"],
		["pic\\&amp;1.png", "pic&amp;1.png"],
	])("a file written as %s in another article stays", async (written, name) => {
		await dfp.write(p("notes/ent/one.md"), article("One", `![](./${written})`));
		await dfp.write(p("notes/ent/two.md"), article("Two", `![](./${written})`));
		await dfp.write(p(`notes/ent/${name}`), "pic");
		await open();

		await removeItem("notes/ent/one.md");

		expect(read(`notes/ent/${name}`)).toBe("pic");
	});

	test("a used file moves even when another file's name runs into the link's syntax", async () => {
		await dfp.write(p("notes/s/_index.md"), article("S", "![](./pic.png)"));
		await dfp.write(p("notes/s/pic.png"), "pic");
		await dfp.write(p("notes/s/pic.png)"), "other");
		await dfp.write(p("notes/ext.md"), article("Ext", "![](./s/pic.png)"));
		await open();

		await removeItem("notes/s/_index.md");

		expect(read("notes/pic.png")).toBe("pic");
		expect(read("notes/ext.md")).toContain("![](./pic.png)");
	});
});

describe("Deleting an article of a multilingual catalog", () => {
	afterAll(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
	});

	beforeEach(async () => {
		await dfp.delete(p("."));
		await dataFp.delete(p("."));
		await dfp.write(p("multi/.doc-root.yaml"), "title: Multi\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n");
		await dfp.write(p("multi/a.md"), article("A", "![](./pic.png)"));
		await dfp.write(p("multi/pic.png"), "pic");
		await dfp.write(p("multi/en/_index.md"), article("EN", ""));
		await dfp.write(p("multi/en/a.md"), article("A", "![](./pic-en.png)"));
		await dfp.write(p("multi/en/pic-en.png"), "pic-en");
		await open();
	});

	test("takes the files of its language versions along, not only the versions", async () => {
		await commands.item.remove.do({
			ctx,
			catalogName: "multi",
			paths: [p("multi/a.md")],
			currentArticlePath: p("multi/a.md"),
		});

		expect(exists("multi/en/a.md")).toBe(false);
		expect(exists("multi/pic.png")).toBe(false);
		expect(exists("multi/en/pic-en.png")).toBe(false);
	});
});
