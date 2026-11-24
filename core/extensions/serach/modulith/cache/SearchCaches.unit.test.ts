import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { type CachedSearchArticle, SearchCaches } from "./SearchCaches";

const memoryStorage = () => {
	const files = new Map<string, string>();
	const storage = {
		read: async (path: Path) => files.get(path.value),
		write: async (path: Path, data: string) => {
			files.set(path.value, data);
		},
		move: async (from: Path, to: Path) => {
			files.set(to.value, files.get(from.value));
			files.delete(from.value);
		},
		exists: async (path: Path) =>
			[...files.keys()].some((file) => file === path.value || file.startsWith(`${path.value}/`)),
		delete: async (path: Path) => {
			for (const file of [...files.keys()])
				if (file === path.value || file.startsWith(`${path.value}/`)) files.delete(file);
		},
	} as unknown as FileProvider;
	return { storage, files };
};

const value: CachedSearchArticle = { title: "Main", resources: [] };
const complete = { list: [{ kind: "article" as const, key: "docs/main.md", fingerprint: "m1" }], complete: true };

describe("SearchCaches", () => {
	test("reads back after a restart what a pass saved", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		(await caches.cacheOf("/ws", "docs", "r1")).put("main", value, complete);
		await caches.save("/ws", "docs");

		const restarted = await new SearchCaches(storage).cacheOf("/ws", "docs", "r1");

		expect(restarted.entries().get("main")?.value).toEqual(value);
	});

	test("keeps one cache a catalog while the recipe holds, and starts empty under another", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const cache = await caches.cacheOf("/ws", "docs", "r1");
		cache.put("main", value, complete);
		await caches.save("/ws", "docs");

		expect(await caches.cacheOf("/ws", "docs", "r1")).toBe(cache);
		expect((await caches.cacheOf("/ws", "docs", "r2")).entries().size).toBe(0);
		expect((await new SearchCaches(storage).cacheOf("/ws", "docs", "r2")).entries().size).toBe(0);
	});

	test("keeps the caches of two catalogs and two workspaces apart", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		for (const [ws, catalog] of [
			["/ws", "docs"],
			["/ws", "guide"],
			["/other", "docs"],
		]) {
			(await caches.cacheOf(ws, catalog, "r1")).put(`${ws}#${catalog}`, value, complete);
			await caches.save(ws, catalog);
		}

		expect(new Set([...files.keys()].map((file) => file.split("/")[1])).size).toBe(3);
		expect([...(await new SearchCaches(storage).cacheOf("/other", "docs", "r1")).entries().keys()]).toEqual([
			"/other#docs",
		]);
	});

	test("forgets a dropped catalog and deletes its file", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		(await caches.cacheOf("/ws", "docs", "r1")).put("main", value, complete);
		await caches.save("/ws", "docs");

		await caches.drop("/ws", "docs");

		expect(files.size).toBe(0);
		expect((await caches.cacheOf("/ws", "docs", "r1")).entries().size).toBe(0);
	});

	test("without storage keeps the cache in memory and writes nothing", async () => {
		const caches = new SearchCaches(undefined);
		const cache = await caches.cacheOf("/ws", "docs", "r1");
		cache.put("main", value, complete);

		await expect(caches.save("/ws", "docs")).resolves.toBeUndefined();
		expect((await caches.cacheOf("/ws", "docs", "r1")).entries().get("main")?.value).toEqual(value);
	});
});
