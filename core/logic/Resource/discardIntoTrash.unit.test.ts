import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import AppTrash from "@core/Resource/AppTrash";
import { discardIntoTrash, undoDiscard } from "@core/Resource/discardIntoTrash";
import ResourceTrash from "@core/Resource/ResourceTrash";
import fs from "fs";
import os from "os";
import path from "path";

describe("Discarded changes", () => {
	let root: string;
	let fp: DiskFileProvider;
	let target: Parameters<typeof discardIntoTrash>[0];

	const file = (name: string) => path.join(root, "docs", name);
	const write = (name: string, content: string) => {
		fs.mkdirSync(path.dirname(file(name)), { recursive: true });
		fs.writeFileSync(file(name), content);
	};
	const read = (name: string) => (fs.existsSync(file(name)) ? fs.readFileSync(file(name), "utf8") : null);

	/** What git does to these files: the new one goes, the changed and the deleted ones come back as published. */
	const gitDiscard = async () => {
		fs.rmSync(file("new/pic.png"));
		write("changed.md", "published");
		write("deleted.md", "published");
	};
	const paths = ["new/pic.png", "changed.md", "deleted.md", "untouched.md"].map((p) => new Path(p));

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "discard-"));
		fp = new DiskFileProvider(root);
		target = { fp, trash: new AppTrash(fp), catalogName: "docs", catalogRoot: new Path("docs") };
		write("new/pic.png", "picture");
		write("changed.md", "edited");
		write("untouched.md", "same");
	});

	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	test("go to the trash: what was never published and what was changed", async () => {
		const undo = await discardIntoTrash(target, paths, gitDiscard);

		expect(undo.trashIds).toHaveLength(2);
		expect(undo.restored).toEqual(["deleted.md"]);
		const kept = await Promise.all(undo.trashIds.map((id) => target.trash.record(id, "docs")));
		expect(kept.map((r) => [r.path, r.content.toString()])).toEqual([
			["new/pic.png", "picture"],
			["changed.md", "edited"],
		]);
	});

	test("come back on undo, and what the discard brought back goes again", async () => {
		const undo = await discardIntoTrash(target, paths, gitDiscard);

		await undoDiscard(target, undo);

		expect(read("new/pic.png")).toBe("picture");
		expect(read("changed.md")).toBe("edited");
		expect(read("deleted.md")).toBeNull();
		expect(read("untouched.md")).toBe("same");
	});

	test("are in the trash even when the discard fails half-way", async () => {
		const failing = async () => {
			fs.rmSync(file("new/pic.png"));
			throw new Error("restore failed");
		};

		await expect(discardIntoTrash(target, paths, failing)).rejects.toThrow("restore failed");

		const kept = await target.trash.deletedSince("docs", new Path("new/pic.png"), 0);
		expect(kept?.content?.toString()).toBe("picture");
	});

	test("come back when the discard fails half-way: what it changed is put back", async () => {
		const failing = async () => {
			write("changed.md", "published");
			throw new Error("restore failed");
		};

		await expect(discardIntoTrash(target, paths, failing)).rejects.toThrow("restore failed");

		expect(read("changed.md")).toBe("edited");
	});

	test("count as deleted when the discard took them, not when they were kept for it", async () => {
		const copiedMeanwhile = { at: 0 };
		const tick = () => new Promise((resolve) => setTimeout(resolve, 2));
		const undo = await discardIntoTrash(target, paths, async () => {
			await tick();
			copiedMeanwhile.at = Date.now();
			await tick();
			await gitDiscard();
		});

		const kept = await target.trash.deletedSince("docs", new Path("new/pic.png"), copiedMeanwhile.at);
		expect(kept?.content?.toString()).toBe("picture");
		expect(await target.trash.deletedSince("docs", new Path("untouched.md"), 0)).toBeNull();
		expect(undo.trashIds).toHaveLength(2);
	});

	test("undo keeps in the trash what was written after the discard", async () => {
		const undo = await discardIntoTrash(target, paths, gitDiscard);
		write("changed.md", "written after");
		write("deleted.md", "edited after");
		// Past the millisecond of the discard's own records.
		await new Promise((resolve) => setTimeout(resolve, 2));
		const since = Date.now();

		await undoDiscard(target, undo);

		expect(read("changed.md")).toBe("edited");
		const changed = await target.trash.deletedSince("docs", new Path("changed.md"), since);
		const deleted = await target.trash.deletedSince("docs", new Path("deleted.md"), since);
		expect(changed?.content?.toString()).toBe("written after");
		expect(deleted?.content?.toString()).toBe("edited after");
	});

	test("are recorded one by one: a record that fails leaves the others readable", async () => {
		const confirm = target.trash.confirm.bind(target.trash);
		let failed = false;
		target.trash.confirm = async (draftId: string) => {
			if (failed) return confirm(draftId);
			failed = true;
			throw new Error("meta not written");
		};

		const undo = await discardIntoTrash(target, paths, gitDiscard);

		const kept = await Promise.all(undo.trashIds.map((id) => target.trash.record(id, "docs")));
		expect(kept.map((r) => [r.path, r.content.toString()])).toEqual([
			["new/pic.png", "picture"],
			["changed.md", "edited"],
		]);
	});

	test("undo keeps an emptied file in the trash before taking it away", async () => {
		const undo = await discardIntoTrash(target, paths, gitDiscard);
		write("deleted.md", "");

		await undoDiscard(target, undo);

		expect(read("deleted.md")).toBeNull();
		const emptied = await target.trash.deletedSince("docs", new Path("deleted.md"), 0);
		expect(emptied?.content?.length).toBe(0);
	});

	test("do not come back into another catalog", async () => {
		const undo = await discardIntoTrash(target, paths, gitDiscard);

		await undoDiscard({ ...target, catalogName: "other" }, undo);

		expect(read("new/pic.png")).toBeNull();
	});

	test("undo removes nothing outside the catalog", async () => {
		fs.writeFileSync(path.join(root, "outside.md"), "keep");

		await undoDiscard(target, { trashIds: [], restored: ["../outside.md"], videos: [] });

		expect(fs.readFileSync(path.join(root, "outside.md"), "utf8")).toBe("keep");
	});

	describe("Videos", () => {
		const videoPaths = ["new/clip.mp4", "changed.mp4"].map((p) => new Path(p));
		/** Git finds the new video gone already and puts the published one back. */
		const gitDiscardVideos = async () => {
			fs.rmSync(file("new/clip.mp4"), { force: true });
			write("changed.mp4", "published");
		};

		beforeEach(() => {
			write("new/clip.mp4", "clip");
			write("changed.mp4", "edited");
		});

		test("are moved to the video trash, not copied, and come back on undo", async () => {
			const readAsBinary = jest.spyOn(fp, "readAsBinary");
			const undo = await discardIntoTrash(target, videoPaths, gitDiscardVideos);

			expect(read("new/clip.mp4")).toBeNull();
			expect(read("changed.mp4")).toBe("published");
			expect(undo.trashIds).toEqual([]);
			expect(readAsBinary).not.toHaveBeenCalled();

			await undoDiscard(target, undo);

			expect(read("new/clip.mp4")).toBe("clip");
			expect(read("changed.mp4")).toBe("edited");
		});

		test("come back to their place when the discard fails", async () => {
			const failing = async () => {
				throw new Error("restore failed");
			};

			await expect(discardIntoTrash(target, videoPaths, failing)).rejects.toThrow("restore failed");

			expect(read("new/clip.mp4")).toBe("clip");
			expect(read("changed.mp4")).toBe("edited");
		});

		test("one whose deletion was discarded goes again on undo, into the video trash", async () => {
			fs.rmSync(file("changed.mp4"));

			const undo = await discardIntoTrash(target, [new Path("changed.mp4")], async () =>
				write("changed.mp4", "published"),
			);
			await undoDiscard(target, undo);

			expect(read("changed.mp4")).toBeNull();
			expect(await new ResourceTrash(fp).locate(new Path("docs/changed.mp4"))).not.toBeNull();
		});

		test("undo takes nothing from outside the video trash", async () => {
			await undoDiscard(target, { trashIds: [], restored: [], videos: [{ path: "x.mp4", entry: "../.." }] });

			expect(read("x.mp4")).toBeNull();
		});
	});
});
