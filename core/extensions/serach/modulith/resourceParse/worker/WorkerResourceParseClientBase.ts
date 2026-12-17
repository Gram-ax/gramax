import { logError } from "@ext/loggers/opentelemetry";
import {
	RESOURCE_PARSE_PARALLEL_LIMIT,
	type ResourceParseClient,
	ResourceParseError,
	type ResourceParseFileArgs,
	type ResourceParseFileResult,
	type ResourceParseFormat,
} from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import { DEFAULT_PARSE_MEMORY_BYTES } from "@ext/serach/modulith/resourceParse/resourceParseMemory";
import type {
	ResourceParseParseResourceFileInMessage,
	ResourceParseParseResourceInMessage,
	ResourceParseWorkerInMessage,
	ResourceParseWorkerOutMessage,
} from "@ext/serach/modulith/resourceParse/worker/types";
import type { SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import { getTransferableBuffer } from "@ext/serach/modulith/utils/getTransferableBuffer";
import { type PoolWorker, WorkerPool } from "@ext/serach/modulith/utils/WorkerPool";
import type { ArticleId } from "@ics/article-search/article";
import type { Buffer } from "buffer";

const WORKER_TASK_TIMEOUT_MS = 60 * 1000;

// A worker is kept for a whole run: replacing it every 20 tasks did not lower the peak on the RSHB catalogs (8.1
// against 7.8 GB) and lost 66 files in parse failures against 10, as every fresh worker is a chance for one.
const WORKER_IDLE_TIMEOUT_MS = 15 * 1000;

type PendingRequest = {
	resolve: (value: WorkerParseResult | null) => void;
	reject: (reason: unknown) => void;
	progressCallback?: (progress: number) => void;
};

type WorkerParseResult = {
	hash?: string;
	items: SearchArticleItems | undefined;
};

type ResourceParseWorkerRequest =
	| Omit<ResourceParseParseResourceInMessage, "requestId" | "maxMemoryBytes">
	| Omit<ResourceParseParseResourceFileInMessage, "requestId" | "maxMemoryBytes">;

export interface ResourceParseWorker extends PoolWorker {
	postMessage(message: ResourceParseWorkerInMessage, transfer?: Transferable[]): void;
}

export abstract class WorkerResourceParseClientBase implements ResourceParseClient {
	private _requestSeq = 0;
	private readonly _pending = new Map<string, PendingRequest>();
	private readonly _workerPool: WorkerPool<ResourceParseWorker>;

	constructor(private readonly _maxMemoryBytes = DEFAULT_PARSE_MEMORY_BYTES) {
		this._workerPool = new WorkerPool<ResourceParseWorker>(
			RESOURCE_PARSE_PARALLEL_LIMIT,
			WORKER_IDLE_TIMEOUT_MS,
			() => this._createWorker(),
		);
	}

	async parseResource(
		articleId: ArticleId,
		title: string,
		format: ResourceParseFormat,
		data: Buffer,
		progressCallback?: (progress: number) => void,
	): Promise<SearchArticleItems | null> {
		const result = await this._parseResource(
			{ type: "parseResource", format, data, articleId, title },
			progressCallback,
		);
		return result?.items ?? null;
	}

	protected async _parseResourceFile(
		args: ResourceParseFileArgs,
		progressCallback?: (progress: number) => void,
	): Promise<ResourceParseFileResult | null> {
		const result = await this._parseResource({ type: "parseResourceFile", ...args }, progressCallback);
		return result?.hash ? { hash: result.hash, items: result.items } : null;
	}

	private async _parseResource(
		message: ResourceParseWorkerRequest,
		progressCallback?: (progress: number) => void,
	): Promise<WorkerParseResult | null> {
		const requestId = this._nextRequestId();
		// The file moves to the worker: a copy would stay in this thread's heap until it is collected
		const transferable = message.type === "parseResource" ? getTransferableBuffer(message.data) : undefined;
		try {
			return await this._workerPool.run((worker) => {
				return new Promise<WorkerParseResult | null>((resolve, reject) => {
					this._pending.set(requestId, { resolve, reject, progressCallback });
					worker.postMessage(
						{ ...message, requestId, maxMemoryBytes: this._maxMemoryBytes },
						transferable ? [transferable] : [],
					);
				});
			}, WORKER_TASK_TIMEOUT_MS);
		} catch (e) {
			this._pending.delete(requestId);
			throw e;
		}
	}

	async terminate(): Promise<void> {
		await this._workerPool.terminate();
	}

	protected abstract _createWorker(): ResourceParseWorker;

	protected async _handleMessage(data: ResourceParseWorkerOutMessage) {
		const type = data.type;
		switch (type) {
			case "progress":
			case "result":
			case "error": {
				const pending = this._pending.get(data.requestId);
				if (!pending) return;
				if (type === "progress") return pending.progressCallback?.(data.progress);

				this._pending.delete(data.requestId);
				if (type === "result") pending.resolve({ hash: data.hash, items: data.items });
				else if (data.parseFailed)
					pending.reject(new ResourceParseError("Resource parser failed", { cause: data.error }, data.hash));
				else
					pending.reject(
						new Error(`Resource parse worker request failed: ${data.error.message}`, { cause: data.error }),
					);
				return;
			}
			default:
				if (isPdfJsServiceMessage(data)) {
					// Ignore pdf.js fake-worker service messages
					// With PDF.js worker disabled, its internal messages leak into our worker channel
					break;
				}
				logError("resource-parse-worker-message-unexpected", undefined, { type });
				break;
		}
	}

	private _nextRequestId(): string {
		return `${++this._requestSeq}`;
	}
}

function isPdfJsServiceMessage(data: object): boolean {
	return (
		data != null &&
		"sourceName" in data &&
		"targetName" in data &&
		"action" in data &&
		data.sourceName === "worker" &&
		data.targetName === "main"
	);
}
