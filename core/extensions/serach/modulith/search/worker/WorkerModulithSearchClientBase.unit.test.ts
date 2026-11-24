import type { SearchWorkerOutMessage } from "@ext/serach/modulith/search/worker/types";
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
