import { CacheFile } from "@core/ContentCache/CacheFile";
import { ContentCache } from "@core/ContentCache/ContentCache";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { type CachedSearchArticle, CatalogCache, SearchCaches, toCached } from "./SearchCaches";

const memoryStorage = () => {
	const files = new Map<string, string>();
	const storage = {
		rootPath: new Path("/cache"),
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

const deferred = () => {
	let resolve: () => void;
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve: () => resolve() };
};

describe("SearchCaches resource lifecycle", () => {
	test("admits exactly eight active catalogs and evicts an idle entry for the ninth", async () => {
		const caches = new SearchCaches(memoryStorage().storage);
		const leases = await Promise.all(
			Array.from({ length: 8 }, (_, index) => caches.acquire("/ws", `boundary-${index}`, "r1")),
		);
		expect(Reflect.get(caches, "_loaded").size).toBe(8);
		await expect(caches.acquire("/ws", "ninth", "r1")).rejects.toBeInstanceOf(DefaultError);
		await leases[0].release();
		const ninth = await caches.acquire("/ws", "ninth", "r1");
		expect(Reflect.get(caches, "_loaded").has("/ws\nboundary-0")).toBe(false);
		for (let index = 1; index < 8; index++)
			expect(Reflect.get(caches, "_loaded").get(`/ws\nboundary-${index}`).value).toBe(leases[index].cache);
		await Promise.all([...leases.slice(1), ninth].map((lease) => lease.release()));
		expect(Reflect.get(caches, "_loaded").size).toBe(8);
	});

	test("protects a pending save with zero readers when admitting another catalog", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		(await caches.cacheOf("/ws", "saving", "r1")).put("main", value, complete);
		const entered = deferred();
		const proceed = deferred();
		const write = storage.write.bind(storage);
		jest.spyOn(storage, "write").mockImplementationOnce(async (...args) => {
			entered.resolve();
			await proceed.promise;
			return write(...args);
		});
		const saving = caches.save("/ws", "saving");
		await entered.promise;
		try {
			for (let index = 0; index < 8; index++) await caches.cacheOf("/ws", `idle-${index}`, "r1");
			const protectedEntry = Reflect.get(caches, "_loaded").get("/ws\nsaving");
			expect(protectedEntry.readers).toBe(0);
			expect(protectedEntry.saves.size).toBe(1);
			expect(Reflect.get(caches, "_loaded").size).toBe(8);
		} finally {
			proceed.resolve();
			await saving;
		}
		expect((await new SearchCaches(storage).cacheOf("/ws", "saving", "r1")).entries().get("main").value).toEqual(
			value,
		);
	});

	test("bounds sequential resident payloads while preserving persisted shards", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		for (let index = 0; index < 24; index++) {
			const name = `catalog-${index}`;
			(await caches.cacheOf("/ws", name, "r1")).put("main", { ...value, title: name }, complete);
			await caches.save("/ws", name);
		}
		expect(Reflect.get(caches, "_loaded").size).toBeLessThanOrEqual(8);
		expect(Reflect.get(caches, "_files").size).toBeLessThanOrEqual(8);
		expect(new Set([...files.keys()].map((path) => path.split("/")[1])).size).toBe(24);
		expect((await caches.cacheOf("/ws", "catalog-0", "r1")).entries().get("main").value.title).toBe("catalog-0");
	});

	test("removes empty reverse dependency buckets after replacement and retain", () => {
		const cache = new ContentCache<CachedSearchArticle>();
		for (let index = 0; index < 100; index++)
			cache.put("main", value, {
				list: [
					{ kind: "file", key: `docs/file-${index}.md`, fingerprint: "f" },
					{ kind: "prop", key: `docs/file-${index}.md\nvariables`, fingerprint: "p" },
				],
				complete: true,
			});
		cache.retain(new Set());
		expect(cache.entries().size).toBe(0);
		expect(Reflect.get(cache, "_readersOf").size).toBe(0);
		expect(Reflect.get(cache, "_propReadersOf").size).toBe(0);
	});

	test("keeps an active neighbor through eviction and releases each lease once", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const first = await caches.acquire("/ws", "docs", "r1");
		const neighbor = await caches.acquire("/ws", "docs", "r1");
		first.cache.put("main", value, complete);
		expect(neighbor.cache).toBe(first.cache);
		const releasing = first.release();
		expect(first.release()).toBe(releasing);
		await releasing;
		for (let index = 0; index < 24; index++) {
			const other = await caches.acquire("/ws", `other-${index}`, "r1");
			other.cache.put("main", value, complete);
			await other.release();
		}
		expect(await caches.cacheOf("/ws", "docs", "r1")).toBe(neighbor.cache);
		expect(neighbor.cache.entries().get("main").value).toEqual(value);
		expect(Reflect.get(caches, "_loaded").get("/ws\ndocs").readers).toBe(1);
		await neighbor.release();
		expect(Reflect.get(caches, "_loaded").get("/ws\ndocs").readers).toBe(0);
	});

	test("preserves dirty failed saves at capacity and admits new data after retry", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const failure = new Error("Expected failed save");
		const write = jest.spyOn(storage, "write").mockRejectedValue(failure);
		for (let index = 0; index < 8; index++) {
			const lease = await caches.acquire("/ws", `dirty-${index}`, "r1");
			lease.cache.put("main", { ...value, title: `dirty-${index}` }, complete);
			await expect(lease.release()).rejects.toBe(failure);
			expect(lease.cache.dirty).toBe(true);
		}
		await expect(caches.acquire("/ws", "new", "r1")).rejects.toBeInstanceOf(DefaultError);
		expect(Reflect.get(caches, "_loaded").size).toBe(8);
		write.mockRestore();
		await caches.save("/ws", "dirty-0");
		const next = await caches.acquire("/ws", "new", "r1");
		await next.release();
		const persisted = await new SearchCaches(storage).cacheOf("/ws", "dirty-0", "r1");
		expect(persisted.entries().get("main").value.title).toBe("dirty-0");
	});

	test("serializes pending writes and retains the newest shared mutation", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const first = await caches.acquire("/ws", "docs", "r1");
		const second = await caches.acquire("/ws", "docs", "r1");
		const entered = deferred();
		const proceed = deferred();
		const write = storage.write.bind(storage);
		jest.spyOn(storage, "write").mockImplementationOnce(async (...args) => {
			entered.resolve();
			await proceed.promise;
			return write(...args);
		});
		first.cache.put("main", value, complete);
		const releasingFirst = first.release();
		await entered.promise;
		second.cache.put("main", { ...value, title: "Newest" }, complete);
		const releasingSecond = second.release();
		await expect(caches.cacheOf("/ws", "docs", "r2")).rejects.toBeInstanceOf(DefaultError);
		proceed.resolve();
		await Promise.all([releasingFirst, releasingSecond]);
		const persisted = await new SearchCaches(storage).cacheOf("/ws", "docs", "r1");
		expect(persisted.entries().get("main").value.title).toBe("Newest");
		expect(first.cache.dirty).toBe(false);
	});

	test("settles every shard write after one save fails before allowing release", async () => {
		const { storage } = memoryStorage();
		const first = new ContentCache<CachedSearchArticle>();
		const second = new ContentCache<CachedSearchArticle>();
		first.put("first", value, complete);
		second.put("second", value, complete);
		const proceed = deferred();
		const entered = deferred();
		const failure = new Error("Expected first shard failure");
		const write = storage.write.bind(storage);
		jest.spyOn(storage, "write").mockImplementation(async (path, data) => {
			if (path.value.startsWith("first")) throw failure;
			entered.resolve();
			await proceed.promise;
			return write(path, data);
		});
		let settled = false;
		const saving = new CatalogCache([first, second]).saveTo(
			[new CacheFile(storage, new Path("first.json")), new CacheFile(storage, new Path("second.json"))],
			"r1",
		);
		const outcome = saving.then(
			() => {
				settled = true;
			},
			(error) => {
				settled = true;
				return error;
			},
		);
		await entered.promise;
		await Promise.resolve();
		expect(settled).toBe(false);
		proceed.resolve();
		expect(await outcome).toBe(failure);
		expect(first.dirty).toBe(true);
		expect(second.dirty).toBe(false);
	});

	test("waits for pending writes before deleting a dropped catalog", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		const cache = await caches.cacheOf("/ws", "docs", "r1");
		cache.put("main", value, complete);
		const entered = deferred();
		const proceed = deferred();
		const write = storage.write.bind(storage);
		jest.spyOn(storage, "write").mockImplementationOnce(async (...args) => {
			entered.resolve();
			await proceed.promise;
			return write(...args);
		});
		const saving = caches.save("/ws", "docs");
		await entered.promise;
		const dropping = caches.drop("/ws", "docs");
		await expect(caches.cacheOf("/ws", "docs", "r2")).rejects.toBeInstanceOf(DefaultError);
		proceed.resolve();
		await Promise.all([saving, dropping]);
		expect(files.size).toBe(0);
		expect(Reflect.get(caches, "_loaded").size).toBe(0);
		expect(Reflect.get(caches, "_files").size).toBe(0);
	});

	test("protects pending loads at capacity and permits another attempt after rejection", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const proceed = deferred();
		const read = Reflect.get(caches, "_read").bind(caches);
		const loader = jest
			.spyOn(caches as never as Record<string, typeof read>, "_read")
			.mockImplementation(async (...args) => {
				await proceed.promise;
				return read(...args);
			});
		const loading = Array.from({ length: 8 }, (_, index) => caches.acquire("/ws", `loading-${index}`, "r1"));
		await expect(caches.acquire("/ws", "overflow", "r1")).rejects.toBeInstanceOf(DefaultError);
		proceed.resolve();
		const leases = await Promise.all(loading);
		await Promise.all(leases.map((lease) => lease.release()));
		loader.mockRejectedValueOnce(new DefaultError("Expected read failure"));
		await expect(caches.acquire("/ws", "retry", "r1")).rejects.toBeInstanceOf(DefaultError);
		const retried = await caches.acquire("/ws", "retry", "r1");
		await retried.release();
		expect(Reflect.get(caches, "_loaded").size).toBeLessThanOrEqual(8);
		expect(Reflect.get(caches, "_files").size).toBeLessThanOrEqual(8);
	});

	test("waits for an active reader before drop and never resurrects removed shards", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		const lease = await caches.acquire("/ws", "docs", "r1");
		lease.cache.put("main", value, complete);
		await caches.save("/ws", "docs");
		const dropping = caches.drop("/ws", "docs");
		expect(caches.drop("/ws", "docs")).toBe(dropping);
		await expect(caches.acquire("/ws", "docs", "r1")).rejects.toBeInstanceOf(DefaultError);
		expect(lease.cache.entries().get("main").value).toEqual(value);
		await lease.release();
		await dropping;
		expect(files.size).toBe(0);
		expect(Reflect.get(caches, "_files").size).toBe(0);
		expect((await caches.cacheOf("/ws", "docs", "r1")).entries().size).toBe(0);
	});

	test("matches evicted readers by recorded dependency paths without loading their payloads", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		for (let index = 0; index < 12; index++) {
			const lease = await caches.acquire("/ws", `catalog-${index}`, "r1");
			lease.cache.put("main", value, {
				list: [
					{ kind: "file", key: index === 0 ? "shared/used.md" : `catalog-${index}/own.md`, fingerprint: "f" },
				],
				complete: true,
			});
			await lease.release();
		}
		const before = Reflect.get(caches, "_loaded").size;
		expect(await caches.catalogsReading("/ws", ["unrelated.md"], "")).toEqual([]);
		expect(await caches.catalogsReading("/ws", ["shared/used.md"], "")).toEqual(["catalog-0"]);
		expect(await caches.catalogsReading("/ws", [], "shared")).toEqual(["catalog-0"]);
		expect(Reflect.get(caches, "_loaded").size).toBe(before);
	});

	test("retains evicted dependency summary when reloading fails with a transient I/O error", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		for (let index = 0; index < 10; index++) {
			const lease = await caches.acquire("/ws", `catalog-${index}`, "r1");
			lease.cache.put("main", value, {
				list: [
					{ kind: "file", key: index === 0 ? "shared/used.md" : `catalog-${index}/own.md`, fingerprint: "f" },
				],
				complete: true,
			});
			await lease.release();
		}
		expect(Reflect.get(caches, "_evictedDeps").has("/ws\ncatalog-0")).toBe(true);
		const read = Reflect.get(caches, "_read").bind(caches);
		const ioError = new Error("transient disk read error");
		jest.spyOn(caches as never as Record<string, typeof read>, "_read").mockRejectedValueOnce(ioError);

		await expect(caches.cacheOf("/ws", "catalog-0", "r1")).rejects.toBe(ioError);
		expect(Reflect.get(caches, "_evictedDeps").has("/ws\ncatalog-0")).toBe(true);
		expect(await caches.catalogsReading("/ws", ["shared/used.md"], "")).toEqual(["catalog-0"]);

		await caches.cacheOf("/ws", "catalog-0", "r1");
		expect(Reflect.get(caches, "_evictedDeps").has("/ws\ncatalog-0")).toBe(false);
	});

	test("blocks new acquires while dropAll waits for active readers", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		const lease = await caches.acquire("/ws", "docs", "r1");
		lease.cache.put("main", value, complete);
		await caches.save("/ws", "docs");
		const dropping = caches.dropAll();
		expect(caches.dropAll()).toBe(dropping);
		await expect(caches.acquire("/ws", "brand-new", "r1")).rejects.toBeInstanceOf(DefaultError);
		expect(caches.cacheUnder("/ws", "brand-new", "r1")).toBeUndefined();
		await lease.release();
		await dropping;
		expect(files.size).toBe(0);
		expect((await caches.cacheOf("/ws", "brand-new", "r1")).entries().size).toBe(0);
	});

	test("cacheUnder degrades to undefined instead of throwing when every resident slot is busy", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const leases = await Promise.all(
			Array.from({ length: 8 }, (_, index) => caches.acquire("/ws", `busy-${index}`, "r1")),
		);
		await expect(caches.cacheUnder("/ws", "ninth", "r1")).resolves.toBeUndefined();
		await Promise.all(leases.map((lease) => lease.release()));
	});
	test("persists checked fragment diagnostics while legacy missing diagnostics stay unknown", async () => {
		const { storage } = memoryStorage();
		const caches = new SearchCaches(storage);
		const cache = await caches.cacheOf("/ws", "docs", "r1");
		cache.put("clean", Reflect.apply(toCached, undefined, ["Clean", undefined, undefined, [], []]), complete);
		cache.put(
			"missing",
			Reflect.apply(toCached, undefined, ["Missing", undefined, undefined, [], ["missing:not-found"]]),
			complete,
		);
		cache.put("usage", toCached("Usage", undefined, undefined, [], [], [], "material-usages"), complete);
		cache.put("legacy", value, complete);
		cache.put(
			"incomplete",
			Reflect.apply(toCached, undefined, ["Incomplete", undefined, undefined, [], ["unavailable"]]),
			{ ...complete, complete: false },
		);
		await caches.save("/ws", "docs");
		const entries = (await new SearchCaches(storage).cacheOf("/ws", "docs", "r1")).entries();
		expect(entries.get("clean")?.value).toHaveProperty("fragmentErrors", []);
		expect(entries.get("clean")?.value.capability).toBe("fulltext");
		expect(entries.get("usage")?.value.capability).toBe("material-usages");
		expect(entries.get("legacy")?.value.capability).toBeUndefined();
		expect(entries.get("missing")?.value).toHaveProperty("fragmentErrors", ["missing:not-found"]);
		expect(entries.get("legacy")?.value).not.toHaveProperty("fragmentErrors");
		expect(entries.has("incomplete")).toBe(false);
	});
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

	test("drops the caches of every catalog at once, in memory and on disk", async () => {
		const { storage, files } = memoryStorage();
		const caches = new SearchCaches(storage);
		for (const [ws, catalog] of [
			["/ws", "docs"],
			["/ws", "guide"],
			["/other", "docs"],
		]) {
			(await caches.cacheOf(ws, catalog, "r1")).put("main", value, complete);
			await caches.save(ws, catalog);
		}

		await caches.dropAll();

		expect(files.size).toBe(0);
		expect((await caches.cacheOf("/ws", "guide", "r1")).entries().size).toBe(0);
		expect((await new SearchCaches(storage).cacheOf("/other", "docs", "r1")).entries().size).toBe(0);
	});

	test("without storage keeps the cache in memory and writes nothing", async () => {
		const caches = new SearchCaches(undefined);
		const cache = await caches.cacheOf("/ws", "docs", "r1");
		cache.put("main", value, complete);

		await expect(caches.save("/ws", "docs")).resolves.toBeUndefined();
		expect((await caches.cacheOf("/ws", "docs", "r1")).entries().get("main")?.value).toEqual(value);
	});
});
