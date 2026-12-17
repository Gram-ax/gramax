import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { SearchWorkerInMessage, SearchWorkerOutMessage } from "@ext/serach/modulith/search/worker/types";
import { type SearchWorker, WorkerModulithSearchClientBase } from "./WorkerModulithSearchClientBase";

class StubSearchClient extends WorkerModulithSearchClientBase {
	readonly replies: unknown[] = [];

	constructor(articleStorageFileProvider: unknown) {
		super({ cacheFileProvider: {} as never, articleStorageFileProvider: articleStorageFileProvider as never });
		this._worker = this._createWorker();
	}

	receive(message: SearchWorkerOutMessage) {
		return this._handleMessage(message);
	}

	protected override _createWorker(): SearchWorker {
		return { postMessage: (message) => this.replies.push(message), terminate: async () => {} } as SearchWorker;
	}
}

class LazySearchClient extends WorkerModulithSearchClientBase {
	readonly workers: SearchWorker[] = [];
	readonly posted: SearchWorkerInMessage[] = [];

	constructor(
		private readonly _failToCreate = false,
		catalogsDbStartupBudgetMs?: number,
	) {
		const root = { rootPath: { value: "/data" } } as never;
		super({ cacheFileProvider: root, articleStorageFileProvider: root, catalogsDbStartupBudgetMs });
	}

	reply(message: SearchWorkerOutMessage) {
		return this._handleMessage(message);
	}

	die(reason: Error) {
		this._failAllPending(reason);
	}

	protected override _createWorker(): SearchWorker {
		if (this._failToCreate) throw new Error("no workers here");
		const worker: SearchWorker = {
			postMessage: (message) => this.posted.push(message),
			terminate: jest.fn(async () => {}),
		};
		this.workers.push(worker);
		return worker;
	}
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("search worker start", () => {
	test("a created client starts no worker", async () => {
		const client = new LazySearchClient();

		await flush();
		await client.terminate();

		expect(client.workers).toHaveLength(0);
	});

	test("the first request starts the worker and goes out after its init is answered", async () => {
		const client = new LazySearchClient();

		const search = client.searchBatch({ items: [] });
		await flush();
		expect(client.posted.map((m) => m.type)).toEqual(["init"]);

		await client.reply({ type: "ok", requestId: client.posted[0].requestId });
		await flush();
		expect(client.posted.map((m) => m.type)).toEqual(["init", "searchBatch"]);

		await client.reply({ type: "searchResult", requestId: client.posted[1].requestId, result: [] });
		await expect(search).resolves.toEqual([]);
	});

	test("requests made during the start share one worker", async () => {
		const client = new LazySearchClient();

		void client.commit();
		void client.searchBatch({ items: [] });
		await flush();

		expect(client.workers).toHaveLength(1);
		expect(client.posted.map((m) => m.type)).toEqual(["init"]);
	});

	test("navigation and hash requests wait for the same worker to initialize", async () => {
		const client = new LazySearchClient();
		const tree = client.catalogsDb({ kind: "read-tree", key: "catalog" });
		const hashes = client.getItemsHashes(["article"]);
		expect(client.posted.map((message) => message.type)).toEqual(["init"]);

		await client.reply({ type: "ok", requestId: client.posted[0].requestId });
		await flush();
		const [, treeRequest, hashRequest] = client.posted;
		expect([treeRequest.type, hashRequest.type]).toEqual(["catalogsDb", "getItemsHashes"]);
		await client.reply({ type: "catalogsDb", requestId: treeRequest.requestId, result: undefined });
		await client.reply({ type: "itemsHashes", requestId: hashRequest.requestId, result: ["hash"] });
		await expect(tree).resolves.toBeUndefined();
		await expect(hashes).resolves.toEqual(["hash"]);
	});

	test("a timed-out cache lookup does not send a request when the worker eventually starts", async () => {
		const client = new LazySearchClient(false, 0);
		await expect(client.catalogsDb({ kind: "read-tree", key: "catalog" })).rejects.toThrow("still starting");
		const search = client.searchBatch({ items: [] });
		await client.reply({ type: "ok", requestId: client.posted[0].requestId });
		await flush();
		expect(client.posted.map((message) => message.type)).toEqual(["init", "searchBatch"]);
		await client.reply({ type: "searchResult", requestId: client.posted[1].requestId, result: [] });
		await expect(search).resolves.toEqual([]);
	});

	test("a cache read the worker does not answer is given up within the budget", async () => {
		const client = new LazySearchClient(false, 10);
		const read = client.catalogsDb({ kind: "read-tree", key: "catalog" });
		await flush();
		await client.reply({ type: "ok", requestId: client.posted[0].requestId });

		const hung = new Promise((resolve) => setTimeout(() => resolve("still waiting"), 200));
		await expect(Promise.race([read, hung])).rejects.toThrow("did not answer in time");
	});

	test("a dirty mark is not given up: the write it guards waits for it", async () => {
		const client = new LazySearchClient(false, 10);
		const mark = jest.fn();
		void client.catalogsDb({ kind: "dirty", paths: ["/mnt/docs"] }).then(mark, mark);
		await flush();
		await client.reply({ type: "ok", requestId: client.posted[0].requestId });

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(mark).not.toHaveBeenCalled();
	});

	test("a stopped worker fails what waits for it, and the next request starts a new one", async () => {
		const client = new LazySearchClient();
		const search = client.searchBatch({ items: [] });
		await flush();
		await client.reply({ type: "ok", requestId: client.posted[0].requestId });
		await flush();

		await client.stop();
		await expect(search).rejects.toThrow("stopped");
		expect(client.workers[0].terminate).toHaveBeenCalled();

		void client.commit();
		await flush();
		expect(client.workers).toHaveLength(2);
		expect(client.posted.at(-1).type).toBe("init");
	});

	test("a failed start answers every request with the search unavailable error", async () => {
		const client = new LazySearchClient(true);
		const progress = jest.fn();

		await expect(client.searchBatch({ items: [] })).rejects.toBeInstanceOf(DefaultError);
		await expect(client.commit()).rejects.toBeInstanceOf(DefaultError);
		await expect(
			client.update({ articles: [], filter: {}, progressCallback: progress } as never),
		).rejects.toBeInstanceOf(DefaultError);

		expect(progress).toHaveBeenCalledWith(1);
	});

	test("a worker that dies during the start fails the requests waiting for it", async () => {
		const client = new LazySearchClient();

		const search = client.searchBatch({ items: [] });
		await flush();
		client.die(new Error("script load failed"));

		await expect(search).rejects.toBeInstanceOf(DefaultError);
	});

	test("a worker whose index did not open is stopped, and lets go of what it holds", async () => {
		const client = new LazySearchClient();

		const search = client.searchBatch({ items: [] });
		await flush();
		await client.reply({
			type: "error",
			requestId: client.posted[0].requestId,
			error: { name: "Error", message: "pool busy" },
		});

		await expect(search).rejects.toBeInstanceOf(DefaultError);
		expect(client.workers[0].terminate).toHaveBeenCalled();
	});

	test("terminate stops a started worker", async () => {
		const client = new LazySearchClient();

		void client.commit();
		await flush();
		await client.terminate();

		expect(client.workers[0].terminate).toHaveBeenCalled();
	});

	test("terminate in the middle of the start stops the worker being started", async () => {
		const client = new LazySearchClient();

		void client.commit();
		await client.terminate();

		expect(client.workers[0].terminate).toHaveBeenCalled();
	});

	test("terminate after the worker could not be created has nothing to stop", async () => {
		const client = new LazySearchClient(true);

		await expect(client.commit()).rejects.toBeInstanceOf(DefaultError);

		await expect(client.terminate()).resolves.toBeUndefined();
	});
});

// Freeing needs ArrayBuffer.prototype.transfer (Node 21+); without it the buffer is left to the collector.
const itFreesBuffers = "transfer" in ArrayBuffer.prototype ? it : it.skip;

describe("WorkerModulithSearchClientBase", () => {
	itFreesBuffers("frees a buffer the search worker moved here once it is written", async () => {
		const written: number[] = [];
		const client = new StubSearchClient({
			write: jest.fn(async (_path, data: Uint8Array) => {
				written.push(data.length);
			}),
		});
		const data = new Uint8Array(new ArrayBuffer(32), 0, 10);

		await client.receive({
			type: "fs",
			requestId: "1",
			scope: "articleStorage",
			method: "write",
			args: { path: "index.kv", data, transferred: true },
		});

		expect(written).toEqual([10]);
		expect(data.buffer.byteLength).toBe(0);
		expect(client.replies).toEqual([{ type: "fs", requestId: "1", ok: true, result: undefined }]);
	});
});
