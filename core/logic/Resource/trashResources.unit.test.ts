import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import AppTrash from "@core/Resource/AppTrash";
import type ResourceManager from "@core/Resource/ResourceManager";
import ResourceTrash from "@core/Resource/ResourceTrash";
import { trashThenDelete } from "@core/Resource/trashResources";
import fs from "fs";
import os from "os";
import path from "path";

describe("A deleted article file", () => {
	let root: string;
	let fp: DiskFileProvider;
	let trash: AppTrash;
	const catalog = { name: "docs", basePath: new Path("docs") };
	const ctx = {} as Context;
	const onDisk = (file: string) => fs.existsSync(path.join(root, "docs", file));

	const resourceManager = (file: string, content: Buffer | null = Buffer.from("bytes")) => {
		fs.mkdirSync(path.join(root, "docs"), { recursive: true });
		if (file !== ".") fs.writeFileSync(path.join(root, "docs", file), "bytes");
		const getContent = jest.fn(async () => content);
		const manager = {
			resolveStored: async () => ({ path: new Path(`./${file}`), absolutePath: new Path(`docs/${file}`) }),
			getContent,
		} as unknown as ResourceManager;
		return { manager, getContent };
	};

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "trash-"));
		fp = new DiskFileProvider(root);
		trash = new AppTrash(fp);
	});

	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	test("goes to the trash, an LFS object pulled first: a pointer would paste nothing", async () => {
		const { manager, getContent } = resourceManager("img.png");

		await trashThenDelete(trash, fp, catalog, manager, new Path("./img.png"), ctx);

		expect(getContent).toHaveBeenCalledWith(new Path("./img.png"), ctx);
		expect((await trash.lastDeleted("docs", new Path("img.png")))?.content.toString()).toBe("bytes");
		expect(onDisk("img.png")).toBe(false);
	});

	test("a video is moved into the video trash, never read into memory", async () => {
		const { manager, getContent } = resourceManager("film.mp4");

		await trashThenDelete(trash, fp, catalog, manager, new Path("./film.mp4"), ctx);

		expect(getContent).not.toHaveBeenCalled();
		expect(onDisk("film.mp4")).toBe(false);
		expect(await new ResourceTrash(fp).locate(new Path("docs/film.mp4"))).not.toBeNull();
	});

	test("leaves the disk for the system trash, as a deleted file always did", async () => {
		const { manager } = resourceManager("img.png");
		const remove = jest.spyOn(fp, "delete");

		await trashThenDelete(trash, fp, catalog, manager, new Path("./img.png"), ctx);

		expect(remove).toHaveBeenCalledWith(new Path("docs/img.png"), true);
	});

	test("one that cannot be read stays where it is", async () => {
		const { manager } = resourceManager("img.png", null);

		await trashThenDelete(trash, fp, catalog, manager, new Path("./img.png"), ctx);

		expect(onDisk("img.png")).toBe(true);
	});

	test("the article's folder, named by `![](./)`, is never deleted", async () => {
		const { manager } = resourceManager(".");

		await trashThenDelete(trash, fp, catalog, manager, new Path("./"), ctx);

		expect(fs.existsSync(path.join(root, "docs"))).toBe(true);
	});
});
