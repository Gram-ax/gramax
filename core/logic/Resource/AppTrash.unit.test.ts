import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import AppTrash, { TRASH_CONTENT_TTL, TRASH_RECORD_TTL } from "@core/Resource/AppTrash";
import fs from "fs";
import os from "os";
import path from "path";

describe("Trash of deleted files", () => {
	let root: string;
	let now: number;
	let trash: AppTrash;

	const records = () => fs.readdirSync(path.join(root, ".storage/trash"));

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "trash-"));
		now = 1_000_000_000_000;
		trash = new AppTrash(new DiskFileProvider(root), () => now);
	});

	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	test("gives back the deleted file", async () => {
		const id = await trash.put("docs", new Path("guide/img.png"), Buffer.from("png"));

		expect((await trash.content(id)).toString()).toBe("png");
		const meta = JSON.parse(fs.readFileSync(path.join(root, ".storage/trash", id, "meta.json"), "utf8"));
		expect(meta).toEqual({ catalogName: "docs", workspace: null, path: "guide/img.png", deletedAt: now });
	});

	test("gives a deletion back only to the workspace it was made in, though the catalog has the same name there", async () => {
		const fp = new DiskFileProvider(root);
		let workspace = "/workspaces/a";
		trash = new AppTrash(
			fp,
			() => now,
			() => workspace,
		);
		await trash.put("docs", new Path("guide/img.png"), Buffer.from("from a"));
		now += 5;
		workspace = "/workspaces/b";
		await trash.put("docs", new Path("guide/img.png"), Buffer.from("from b"));

		workspace = "/workspaces/a";
		expect((await trash.lastDeleted("docs", new Path("guide/img.png")))?.content.toString()).toBe("from a");
		expect((await trash.deletedSince("docs", new Path("guide/img.png"), now))?.content).toBeUndefined();
		workspace = "/workspaces/c";
		expect(await trash.namesIn("docs", new Path("guide"))).toEqual([]);
		expect(await trash.lastDeleted("docs", new Path("guide/img.png"))).toBeNull();
	});

	test("a record undo put back is no longer the file: paste reads the disk, the name is free", async () => {
		const id = await trash.put("docs", new Path("guide/img.png"), Buffer.from("png"));

		await trash.markReturned(id);

		expect(await trash.deletedSince("docs", new Path("guide/img.png"), 0)).toBeNull();
		expect(await trash.lastDeleted("docs", new Path("guide/img.png"))).toBeNull();
		expect(await trash.namesIn("docs", new Path("guide"))).toEqual([]);
	});

	test("a kept file is no deletion until confirmed, and a dropped one leaves nothing", async () => {
		const kept = await trash.keep("docs", new Path("img.png"), Buffer.from("png"));
		const dropped = await trash.keep("docs", new Path("other.png"), Buffer.from("other"));

		expect(await trash.deletedSince("docs", new Path("img.png"), 0)).toBeNull();
		now += 5;
		const id = await trash.confirm(kept);
		await trash.drop(dropped);

		expect(id.startsWith(`${now}-`)).toBe(true);
		expect((await trash.deletedSince("docs", new Path("img.png"), now))?.content.toString()).toBe("png");
		expect(records()).toEqual([id]);
	});

	test("names the files of a folder undo may still bring back, while their bytes are kept", async () => {
		await trash.put("docs", new Path("guide/img.png"), Buffer.from("png"));
		await trash.put("docs", new Path("guide/deep/other.png"), Buffer.from("png"));
		await trash.put("notes", new Path("guide/note.png"), Buffer.from("png"));
		await trash.keep("docs", new Path("guide/kept.png"), Buffer.from("png"));

		expect(await trash.namesIn("docs", new Path("guide"))).toEqual(["img.png"]);
		now += TRASH_CONTENT_TTL + 1;
		expect(await trash.namesIn("docs", new Path("guide"))).toEqual([]);
	});

	test("names the files of a folder without reading their bytes", async () => {
		const fp = new DiskFileProvider(root);
		trash = new AppTrash(fp, () => now);
		await trash.put("docs", new Path("guide/img.png"), Buffer.from("png"));
		const readAsBinary = jest.spyOn(fp, "readAsBinary");

		expect(await trash.namesIn("docs", new Path("guide"))).toEqual(["img.png"]);
		expect(readAsBinary).not.toHaveBeenCalled();
	});

	test("a record that cannot be read does not hide the others", async () => {
		const broken = path.join(root, ".storage/trash", `${now}-broken`);
		fs.mkdirSync(broken, { recursive: true });
		fs.writeFileSync(path.join(broken, "meta.json"), "{");
		now += 1;
		await trash.put("docs", new Path("img.png"), Buffer.from("png"));

		expect((await trash.deletedSince("docs", new Path("img.png"), 0))?.content.toString()).toBe("png");
		expect(await trash.namesIn("docs", new Path(""))).toEqual(["img.png"]);
	});

	test("forgets the file after a day but keeps the record", async () => {
		const id = await trash.put("docs", new Path("img.png"), Buffer.from("png"));

		now += TRASH_CONTENT_TTL + 1;
		await trash.cleanup();

		expect(await trash.content(id)).toBeNull();
		expect(records()).toEqual([id]);
	});

	test("forgets the record after a month", async () => {
		await trash.put("docs", new Path("img.png"), Buffer.from("png"));

		now += TRASH_RECORD_TTL + 1;
		await trash.cleanup();

		expect(records()).toEqual([]);
	});

	test("does not take an unfinished record for a record", async () => {
		const draft = path.join(root, ".storage/trash", `draft-${now}-x`);
		fs.mkdirSync(draft, { recursive: true });
		fs.writeFileSync(path.join(draft, "content"), "png");

		expect(await trash.content(`draft-${now}-x`)).toBeNull();
		now += TRASH_CONTENT_TTL + 1;
		await trash.cleanup();
		expect(records()).toEqual([]);
	});

	test("refuses an id that is not a record name", async () => {
		fs.mkdirSync(path.join(root, "secret"));
		fs.writeFileSync(path.join(root, "secret/content"), "x");

		expect(await trash.content("../../secret")).toBeNull();
	});

	describe("remembers what the copied files were", () => {
		const file = { path: "guide/img.png", size: 3, hash: "abc" };
		const copyId = () => `${now}-copy`;

		test("for paste from the same catalog", async () => {
			await trash.rememberCopy(copyId(), "docs", [file]);

			expect(await trash.rememberedFile(copyId(), "docs", new Path("guide/img.png"))).toEqual(file);
			expect(await trash.rememberedFile(copyId(), "other", new Path("guide/img.png"))).toBeNull();
			expect(await trash.rememberedFile(copyId(), "docs", new Path("guide/other.png"))).toBeNull();
		});

		test("for a day, as long as deleted bytes", async () => {
			const id = copyId();
			await trash.rememberCopy(id, "docs", [file]);

			now += TRASH_CONTENT_TTL + 1;
			await trash.cleanup();

			expect(await trash.rememberedFile(id, "docs", new Path("guide/img.png"))).toBeNull();
		});

		test("not under an id that could leave the trash", async () => {
			await trash.rememberCopy("../../escape", "docs", [file]);

			expect(fs.existsSync(path.join(root, ".storage/trash"))).toBe(false);
		});
	});
});
