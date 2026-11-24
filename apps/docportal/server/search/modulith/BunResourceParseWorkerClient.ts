import type {
	ResourceParseFileArgs,
	ResourceParseFileResult,
} from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import {
	type ResourceParseWorker,
	WorkerResourceParseClientBase,
} from "@ext/serach/modulith/resourceParse/worker/WorkerResourceParseClientBase";
import type { ProgressCallback } from "@ics/article-search-utils";

export class BunResourceParseWorkerClient extends WorkerResourceParseClientBase {
	// Under Bun a terminated worker does not give its memory back, each new one adds to it: 3.3 GB on a portal of 78 catalogs.
	private constructor() {
		super({ idleTimeoutMs: Number.POSITIVE_INFINITY, maxTasks: Number.POSITIVE_INFINITY });
	}

	static async create(): Promise<BunResourceParseWorkerClient> {
		return new BunResourceParseWorkerClient();
	}

	async parseResourceFile(
		args: ResourceParseFileArgs,
		progressCallback?: ProgressCallback,
	): Promise<ResourceParseFileResult | null> {
		return await this._parseResourceFile(args, progressCallback);
	}

	protected override _createWorker(): ResourceParseWorker {
		const workerPath = new URL("./search/modulith/resourceParse.bun.worker.js", import.meta.url).href;
		const worker = new Worker(workerPath);
		worker.onmessage = (event) => this._handleMessage(event.data);
		return {
			postMessage: worker.postMessage.bind(worker),
			terminate: async () => {
				worker.terminate();
			},
			addEventListener: (type, listener) => {
				worker.addEventListener(type, listener);
			},
			removeEventListener: (type, listener) => {
				worker.removeEventListener(type, listener);
			},
		};
	}
}
