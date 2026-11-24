/** @jest-environment node */
import Path from "@core/FileProvider/Path/Path";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import StorageProvider from "@ext/storage/logic/StorageProvider";

const MAX_CONCURRENT = 3;

type Deferred = { promise: Promise<unknown>; resolve: () => void; reject: (e: Error) => void };

const defer = (): Deferred => {
	let resolve: () => void;
	let reject: (e: Error) => void;
	const promise = new Promise<unknown>((res, rej) => {
		resolve = () => res(null);
		reject = rej;
	});
	// the queue only reaches these through Promise.race, which does not count as handling a rejection
	promise.catch(() => null);
	return { promise, resolve, reject };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// the queue is private; the test drives it directly because there is no public way to occupy a slot
type QueueInternals = { [method: string]: (...args: unknown[]) => Promise<unknown> };

const takeSlot = (sp: StorageProvider, started: string[], name: string, d: Deferred) =>
	(sp as never as QueueInternals)
		._takeSlot(() => {
			started.push(name);
			return d.promise;
		})
		.catch(() => null);

describe("StorageProvider clone queue", () => {
	it("never runs more clones at once than the limit allows", async () => {
		const sp = new StorageProvider();
		const started: string[] = [];
		const clones = Array.from({ length: 6 }, () => defer());

		// every clone is requested in the same tick, the way a workspace clones its catalogs
		const slots = clones.map((d, i) => takeSlot(sp, started, `rep-${i}`, d));

		await flush();
		expect(started).toEqual(["rep-0", "rep-1", "rep-2"]);

		clones[0].resolve();
		await flush();

		expect(started).toHaveLength(MAX_CONCURRENT + 1);
		expect(started).toContain("rep-3");

		for (const clone of clones) clone.resolve();
		await Promise.all(slots);
		expect(started).toHaveLength(clones.length);
	});

	it("hands the freed slot to the queue when a clone fails", async () => {
		const sp = new StorageProvider();
		const started: string[] = [];
		const clones = Array.from({ length: 4 }, () => defer());

		const slots = clones.map((d, i) => takeSlot(sp, started, `rep-${i}`, d));

		await flush();
		clones[0].reject(new Error("clone failed"));
		await flush();

		expect(started).toContain("rep-3");

		for (const clone of clones.slice(1)) clone.resolve();
		await Promise.all(slots);
	});
});

describe("StorageProvider.clone when the failed clone's folder cannot be removed", () => {
	const root = new Path("/workspace");
	const out = new Path("undeletable");

	const cloneFailingToCleanUp = () => {
		const sp = new StorageProvider();
		const clone = defer();
		jest.spyOn(sp as never as QueueInternals, "_cloneStorageBasedOnType").mockReturnValue(clone.promise);
		const fs = {
			fp: {
				default: () => ({ rootPath: root }),
				exists: jest.fn().mockResolvedValue(true),
				readdir: jest.fn().mockResolvedValue([]),
				delete: jest.fn().mockRejectedValue(new Error("folder is locked")),
			},
		} as never;
		const cloning = sp.clone(fs, { out, data: {} as never, branch: "master", onFinish: jest.fn() });
		return { sp, cloning, fail: clone.reject };
	};

	it("still ends the clone with the clone's own error", async () => {
		const { sp, cloning, fail } = cloneFailingToCleanUp();

		fail(new DefaultError("remote is gone"));

		await expect(cloning).resolves.toMatchObject({ type: "error" });
		const progress = sp.getCloneProgress(root.join(out));
		expect(progress.type).toBe("error");
		expect(progress.type === "error" && progress.data.error.message).toBe("remote is gone");
	});

	it("releases whoever waits for the clone to end", async () => {
		const { sp, cloning, fail } = cloneFailingToCleanUp();
		const onDone = jest.fn();
		await flush();
		sp.onCloneDone(root.join(out), onDone);

		fail(new DefaultError("remote is gone"));
		await cloning.catch(() => null);

		expect(onDone).toHaveBeenCalledTimes(1);
	});
});

describe("StorageProvider.clone when a listener throws as the clone finishes", () => {
	const root = new Path("/workspace");
	const out = new Path("cloned");

	it("keeps the cloned folder, finishes the clone and notifies the other listeners", async () => {
		const sp = new StorageProvider();
		const clone = defer();
		jest.spyOn(sp as never as QueueInternals, "_cloneStorageBasedOnType").mockReturnValue(clone.promise);
		const fp = {
			default: () => ({ rootPath: root }),
			exists: jest.fn().mockResolvedValue(true),
			readdir: jest.fn().mockResolvedValue([]),
			delete: jest.fn(),
		};
		const cloning = sp.clone({ fp } as never, { out, data: {} as never, branch: "master", onFinish: jest.fn() });

		const notified = jest.fn();
		sp.onCloneDone(root.join(out), () => {
			throw new Error("listener failed");
		});
		sp.onCloneDone(root.join(out), notified);
		clone.resolve();

		await expect(cloning).resolves.toMatchObject({ type: "finish" });
		expect(fp.delete).not.toHaveBeenCalled();
		expect(sp.getCloneProgress(root.join(out)).type).toBe("finish");
		expect(notified).toHaveBeenCalledTimes(1);
	});
});

describe("StorageProvider clone cleanup", () => {
	const cloneThatFails = async (folder: { exists: boolean; files: string[] }) => {
		const sp = new StorageProvider();
		Reflect.set(sp, "_cloneStorageBasedOnType", async () => {
			folder.exists = true;
			folder.files.push(".git");
			throw new Error("already exists and is not an empty directory");
		});
		const fp = {
			default: () => ({ rootPath: new Path("/ws") }),
			exists: async () => folder.exists,
			readdir: async () => [...folder.files],
			delete: jest.fn(async (_path: Path) => {
				folder.exists = false;
			}),
		};

		const progress = await sp.clone({ fp } as never, { out: new Path("docs"), data: null, branch: null } as never);

		return { progress, deleted: fp.delete.mock.calls.map(([path]) => path.value) };
	};

	it("keeps a folder that had files before the clone", async () => {
		const { progress, deleted } = await cloneThatFails({ exists: true, files: ["kit"] });

		expect(progress.type).toBe("error");
		expect(deleted).toEqual([]);
	});

	it("removes what a failed clone made", async () => {
		for (const folder of [
			{ exists: false, files: [] },
			{ exists: true, files: [] },
		]) {
			const { progress, deleted } = await cloneThatFails(folder);

			expect(progress.type).toBe("error");
			expect(deleted).toEqual(["docs"]);
		}
	});
});
