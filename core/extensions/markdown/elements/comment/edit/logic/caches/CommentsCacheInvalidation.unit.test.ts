import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import CommentsCountCache from "./CommentsCountCache";
import { CommentsSearchCache } from "./CommentsSearchCache";

type FileStructureCreateEvent = Event<"before-item-create", { mutableItem: { item: unknown } }>;

const createCacheDependencies = (cacheFile: string, cacheData: string) => {
	let cacheExists = true;
	const repositoryEvents = createEventEmitter<RepositoryEvents>();
	const catalogEvents = createEventEmitter<CatalogEvents>();
	const createCatalog = () =>
		({
			name: "notes",
			events: catalogEvents,
			repo: { events: repositoryEvents },
			findItemByItemPath: () => null,
		}) as unknown as Catalog;
	const catalog = createCatalog();
	const fp = {
		rootPath: new Path("/workspace"),
		exists: jest.fn(async (path) => cacheExists && path.value.endsWith(cacheFile)),
		read: jest.fn(async () => cacheData),
		write: jest.fn(async () => undefined),
		delete: jest.fn(async () => {
			if (!cacheExists) throw Object.assign(new Error("already deleted"), { code: "NotFound" });
			cacheExists = false;
		}),
	} as unknown as FileProvider;
	const fs = {
		events: createEventEmitter<FileStructureCreateEvent>(),
	} as unknown as FileStructure;
	const commentProvider = {} as CommentProvider;
	const repositoryEventTokens = [
		repositoryEvents.on("checkout", (args) => catalogEvents.emit("checkout", { catalog, ...args })),
		repositoryEvents.on("sync", (args) => catalogEvents.emit("sync", { catalog, ...args })),
	];

	return { catalog, createCatalog, commentProvider, fp, fs, repositoryEvents, repositoryEventTokens };
};

describe("comments cache invalidation", () => {
	test("checkout does not reload the stale count cache from disk", async () => {
		const deps = createCacheDependencies(
			"comments-count.json",
			JSON.stringify({ "notes/article.md": { hash: null, comments: [["comment-id", "reviewer@example.com"]] } }),
		);

		const remove = jest.mocked(deps.fp.delete).getMockImplementation();
		let deleting = false;
		jest.mocked(deps.fp.delete).mockImplementation(async (...args) => {
			if (deleting) throw new Error("I/O error deleting comments-count.json");
			deleting = true;
			try {
				await Promise.resolve();
				return await remove(...args);
			} finally {
				deleting = false;
			}
		});

		const caches = Array.from(
			{ length: 4 },
			() => new CommentsCountCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider),
		);
		const cache = caches[0];
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });

		expect(await cache.getCommentsCache()).toHaveProperty("size", 1);
		await deps.repositoryEvents.emit("checkout", { repo: deps.catalog.repo, branch: "other" });

		expect(await cache.getCommentsCache()).toHaveProperty("size", 0);
		expect(deps.fp.delete).toHaveBeenCalledTimes(1);

		const restartedCache = new CommentsCountCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);
		expect(await restartedCache.getCommentsCache()).toHaveProperty("size", 0);
	});

	test.each([
		["comments-count.json", CommentsCountCache],
		["comments-search.json", CommentsSearchCache],
	] as const)("invalidation waits for a pending write to %s before removing the file", async (file, CommentCache) => {
		const deps = createCacheDependencies(file, "{}");
		const writer = new CommentCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);
		const reader = new CommentCache(deps.fp, deps.fs, deps.createCatalog(), deps.commentProvider);
		const remove = jest.mocked(deps.fp.delete).getMockImplementation();
		let writing = false;
		let invalidation: Promise<void>;
		jest.mocked(deps.fp.write).mockImplementation(async () => {
			writing = true;
			invalidation = reader.invalidate();
			void invalidation.catch(() => undefined);
			await Promise.resolve();
			writing = false;
		});
		jest.mocked(deps.fp.delete).mockImplementation(async (...args) => {
			if (writing) throw new Error(`I/O error deleting ${file} during a write`);
			await remove(...args);
		});

		await writer.updateCatalog({});
		await invalidation;

		expect(deps.fp.delete).toHaveBeenCalledTimes(1);
		expect(await deps.fp.exists(new Path(file))).toBe(false);
	});

	test("failed deletion releases the file for the next invalidation", async () => {
		const deps = createCacheDependencies("comments-count.json", "{}");
		const cache = new CommentsCountCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);
		jest.mocked(deps.fp.delete).mockRejectedValueOnce(new Error("I/O error deleting comments-count.json"));

		const failed = cache.invalidate();
		const next = cache.invalidate();
		await expect(failed).rejects.toThrow("I/O error");
		await expect(next).resolves.toBeUndefined();
		expect(await deps.fp.exists(new Path("comments-count.json"))).toBe(false);
	});

	test("a pending read does not restore count cache entries after invalidation", async () => {
		const deps = createCacheDependencies(
			"comments-count.json",
			JSON.stringify({ "notes/article.md": { hash: null, comments: [["comment-id", "reviewer@example.com"]] } }),
		);
		const cache = new CommentsCountCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);
		const read = jest.mocked(deps.fp.read).getMockImplementation();
		let invalidation: Promise<void>;
		jest.mocked(deps.fp.read).mockImplementation(async (...args) => {
			invalidation = cache.invalidate();
			return read(...args);
		});

		expect(await cache.getCommentsCache()).toHaveProperty("size", 0);
		await invalidation;
		expect(deps.fp.delete).toHaveBeenCalledTimes(1);
	});

	test("sync does not reload the stale search cache from disk", async () => {
		const deps = createCacheDependencies(
			"comments-search.json",
			JSON.stringify({
				"notes/article.md": {
					hash: null,
					comments: [["comment-id", { content: "stale", answers: [] }]],
				},
			}),
		);
		const caches = Array.from(
			{ length: 4 },
			() => new CommentsSearchCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider),
		);
		const cache = caches[0];
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });
		deps.catalog.events.emitSync("repository-set", { catalog: deps.catalog });

		expect(await cache.getSearchCache()).toHaveProperty("size", 1);
		await deps.repositoryEvents.emit("sync", { repo: deps.catalog.repo, isVersionChanged: true });

		expect(await cache.getSearchCache()).toHaveProperty("size", 0);
		expect(deps.fp.delete).toHaveBeenCalledTimes(1);

		const restartedCache = new CommentsSearchCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);
		expect(await restartedCache.getSearchCache()).toHaveProperty("size", 0);
	});
});
