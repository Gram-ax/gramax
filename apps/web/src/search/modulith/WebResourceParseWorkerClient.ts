import type {
	ResourceParseFileArgs,
	ResourceParseFileResult,
} from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import { parseMemoryBytesFor } from "@ext/serach/modulith/resourceParse/resourceParseMemory";
import {
	type ResourceParseWorker,
	WorkerResourceParseClientBase,
} from "@ext/serach/modulith/resourceParse/worker/WorkerResourceParseClientBase";
import type { ProgressCallback } from "@ics/article-search-utils";

export class WebWorkerResourceParseClient extends WorkerResourceParseClientBase {
	protected constructor(maxMemoryBytes: number) {
		super(maxMemoryBytes);
	}

	/** `totalMemoryBytes`: the machine's memory, where the platform tells it. */
	static async create(totalMemoryBytes: number | undefined): Promise<WebWorkerResourceParseClient> {
		return new WebWorkerResourceParseClient(parseMemoryBytesFor(totalMemoryBytes));
	}

	protected override _createWorker(): ResourceParseWorker {
		const worker = new Worker(new URL("./resourceParse.web.worker", import.meta.url), {
			type: "module",
		});

		worker.addEventListener("message", (event) => this._handleMessage(event.data));
		return {
			postMessage: (message, transfer) => {
				worker.postMessage(message, transfer ?? []);
			},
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

/** On the web the worker reads each file from OPFS itself; the desktop's worker cannot reach its files. */
export class OpfsResourceParseClient extends WebWorkerResourceParseClient {
	static override async create(totalMemoryBytes: number | undefined): Promise<OpfsResourceParseClient> {
		return new OpfsResourceParseClient(parseMemoryBytesFor(totalMemoryBytes));
	}

	async parseResourceFile(
		args: ResourceParseFileArgs,
		progressCallback?: ProgressCallback,
	): Promise<ResourceParseFileResult | null> {
		return await this._parseResourceFile(args, progressCallback);
	}
}
