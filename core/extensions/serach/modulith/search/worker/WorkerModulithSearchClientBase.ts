import type { CatalogsDbCall, CatalogsDbRequest } from "@core/CatalogsDb/CatalogsDb";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { addEvent, Level, logError } from "@ext/loggers/opentelemetry";
import { TENANT_NAME } from "@ext/serach/modulith/consts";
import type { SearchArticleMetadata } from "@ext/serach/modulith/SearchArticle";
import type {
	GetArticlePayloadsArgs,
	GetArticlePayloadsResult,
	ModulithSearchClient,
	SearchBatchArgs,
	SearchResult,
	UpdateArgs,
} from "@ext/serach/modulith/search/ModulithSearchClient";
import type {
	SearchIndexEngine,
	SearchWorkerFsInMessage,
	SearchWorkerFsOutMessage,
	SearchWorkerInMessage,
	SearchWorkerOutMessage,
} from "@ext/serach/modulith/search/worker/types";
import { releaseBuffer } from "@ext/serach/modulith/utils/releaseBuffer";
import { createSimpleError } from "@ext/serach/modulith/utils/SimpleError";
import { searchUnavailableError } from "@ext/serach/UnavailableSearcher";

type PendingRequest<T> = {
	resolve: (value: T) => void;
	reject: (reason: unknown) => void;
	progressCallback?: (value: number) => void;
};

export interface SearchWorker {
	postMessage(message: SearchWorkerInMessage): void;
	terminate(): Promise<void>;
}

export interface WorkerModulithSearchClientBaseOptions {
	cacheFileProvider: FileProvider;
	articleStorageFileProvider: FileProvider;
	engine?: SearchIndexEngine;
	catalogsDbStartupBudgetMs?: number;
}

// What opening a catalog or an article reads: a read the worker does not answer in time is read from the files instead.
const CACHE_READS = new Set<CatalogsDbRequest["kind"]>(["read-cache", "read-tree", "read-trees"]);

export abstract class WorkerModulithSearchClientBase implements ModulithSearchClient {
	private _requestSeq = 0;
	private _workerFailure?: Error;
	protected _worker!: SearchWorker;
	private readonly _pending = new Map<string, PendingRequest<unknown>>();
	private _started: Promise<void> | undefined;
	private _open = false;
	private _onIndexReopened: (() => void) | undefined;

	constructor(private readonly _options: WorkerModulithSearchClientBaseOptions) {}

	async update({ articles, filter, progressCallback }: UpdateArgs): Promise<void> {
		return this._request<void>(
			(requestId) => ({ type: "update", requestId, args: { articles, filter } }),
			progressCallback,
		).finally(() => progressCallback?.(1));
	}

	async searchBatch({ items }: SearchBatchArgs): Promise<SearchResult[][]> {
		return this._request((requestId) => ({ type: "searchBatch", requestId, args: { items } }));
	}

	async getArticlePayloads<TMetadata extends SearchArticleMetadata = SearchArticleMetadata>(
		args: GetArticlePayloadsArgs,
	): Promise<GetArticlePayloadsResult<TMetadata>> {
		return this._request((requestId) => ({ type: "getArticlePayloads", requestId, args }));
	}

	async getItemsHashes(articleIds: string[]): Promise<(string | undefined)[]> {
		return this._request((requestId) => ({ type: "getItemsHashes", requestId, articleIds }));
	}

	catalogsDb: CatalogsDbCall = async (request) => {
		if ("ifOpen" in request && request.ifOpen && !this._open) return undefined;
		const budget = this._options.catalogsDbStartupBudgetMs;
		if (budget !== undefined && request.kind !== "search-state" && request.kind !== "search-saved") {
			let deadline: ReturnType<typeof setTimeout> | undefined;
			try {
				await Promise.race([
					this._ensureStarted(),
					new Promise<never>((_, reject) => {
						deadline = setTimeout(
							() => reject(new Error("Catalogs database worker still starting")),
							budget,
						);
					}),
				]);
			} finally {
				clearTimeout(deadline);
			}
		}
		const replyBudget = budget !== undefined && CACHE_READS.has(request.kind) ? budget : undefined;
		return this._request((requestId) => ({ type: "catalogsDb", requestId, request }), undefined, replyBudget);
	};

	async commit(): Promise<void> {
		return this._request((requestId) => ({ type: "commit", requestId }));
	}

	async terminate(): Promise<void> {
		// A worker that could not be created leaves `_started` rejected and nothing to stop.
		if (this._started && this._worker) await this._worker.terminate();
	}

	/** The worker opens the whole index when it starts, so a client that is only created costs nothing. */
	protected _ensureStarted(): Promise<void> {
		this._started ??= this._init().then(
			() => {
				this._open = true;
			},
			(error) => {
				// A worker that could not open the index would hold its files and its lock on them for nothing.
				if (this._worker) void this._worker.terminate();
				throw searchUnavailableError(error);
			},
		);
		return this._started;
	}

	private async _request<T>(
		message: (requestId: string) => SearchWorkerInMessage,
		progressCallback?: (value: number) => void,
		replyBudgetMs?: number,
	): Promise<T> {
		await this._ensureStarted();
		if (this._workerFailure) throw searchUnavailableError(this._workerFailure);
		const requestId = this._nextRequestId();
		return new Promise<T>((resolve, reject) => {
			this._pending.set(requestId, { resolve, reject, progressCallback });
			this._worker.postMessage(message(requestId));
			if (replyBudgetMs === undefined) return;
			// Rejecting a request already answered does nothing.
			setTimeout(() => {
				this._pending.delete(requestId);
				reject(new Error("Search worker did not answer in time"));
			}, replyBudgetMs);
		});
	}

	onIndexReopened(listener: () => void): void {
		this._onIndexReopened = listener;
	}

	/** Stops the worker and lets go of what it holds; a later request starts a new one. */
	async stop(): Promise<void> {
		const started = this._started;
		this._started = undefined;
		this._open = false;
		this._rejectPending(new Error("Search worker stopped"));
		if (started && this._worker) await this._worker.terminate();
	}

	protected _failAllPending(reason: Error): void {
		this._workerFailure = reason;
		this._rejectPending(reason);
	}

	private _rejectPending(reason: Error): void {
		if (this._pending.size === 0) return;
		const pending = Array.from(this._pending.values());
		this._pending.clear();
		for (const p of pending) p.reject(reason);
	}

	protected async _init(): Promise<void> {
		this._worker = this._createWorker();

		const cacheRoot = this._options.cacheFileProvider.rootPath.value;
		const articleStorageRoot = this._options.articleStorageFileProvider.rootPath.value;

		const requestId = this._nextRequestId();
		await new Promise<void>((resolve, reject) => {
			this._pending.set(requestId, { resolve, reject });
			this._worker.postMessage({
				type: "init",
				requestId,
				tenant: TENANT_NAME,
				cacheRoot,
				articleStorageRoot,
				engine: this._options.engine,
			});
		});
	}

	protected abstract _createWorker(): SearchWorker;

	protected async _handleMessage(data: SearchWorkerOutMessage) {
		if (data == null) {
			addEvent("search-worker.client.nullish-message", Level.Commands, { received: String(data) });
			return;
		}
		const type = data.type;
		switch (type) {
			case "fs":
				return await this._handleFsRequest(data);
			case "indexReopened":
				return this._onIndexReopened?.();
			case "progress":
			case "ok":
			case "searchResult":
			case "getArticlePayloads":
			case "itemsHashes":
			case "catalogsDb":
			case "error": {
				const pending = this._pending.get(data.requestId);
				if (!pending) return;
				if (type === "progress") return pending.progressCallback?.(data.progress);

				this._pending.delete(data.requestId);
				if (type === "ok") pending.resolve(undefined);
				else if (type === "error")
					pending.reject(new Error("Search worker request failed", { cause: data.error }));
				else if (type === "searchResult") pending.resolve(data.result);
				else if (type === "getArticlePayloads" || type === "itemsHashes" || type === "catalogsDb")
					pending.resolve(data.result);
				return;
			}
			default:
				logError("search-worker-message-unexpected", undefined, { type });
		}
	}

	private async _handleFsRequest(data: SearchWorkerFsOutMessage): Promise<void> {
		const provider =
			data.scope === "cache" ? this._options.cacheFileProvider : this._options.articleStorageFileProvider;

		let result: unknown;

		try {
			switch (data.method) {
				case "exists":
					result = await provider.exists(new Path(data.args.path as string));
					break;
				case "write":
					result = await provider.write(
						new Path(data.args.path as string),
						data.args.data as string | Buffer,
					);
					// The worker moved the buffer here for this write alone; the next collection may be far off
					if (data.args.transferred) releaseBuffer((data.args.data as Uint8Array).buffer);
					break;
				case "read":
					result = await provider.read(new Path(data.args.path as string));
					break;
				case "readAsArrayBuffer": {
					result = await provider.readAsBinary(new Path(data.args.path as string));
					break;
				}
				case "delete":
					result = await provider.delete(new Path(data.args.path as string));
					break;
				case "mkdir":
					result = await provider.mkdir(new Path(data.args.path as string), data.args.mode as number);
					break;
				case "readdir":
					result = await provider.readdir(new Path(data.args.path as string));
					break;
				case "isRootPathExists":
					result = await provider.isRootPathExists();
					break;
				case "createRootPathIfNeed":
					result = await provider.createRootPathIfNeed();
					break;
				default:
					logError("search-worker-fs-method-unexpected", undefined, { method: data.method });
			}

			const response: SearchWorkerFsInMessage = {
				type: "fs",
				requestId: data.requestId,
				ok: true,
				result,
			};

			this._worker.postMessage(response);
		} catch (e) {
			const err = e instanceof Error ? e : new Error(String(e));
			const response: SearchWorkerFsInMessage = {
				type: "fs",
				requestId: data.requestId,
				ok: false,
				error: createSimpleError(err),
			};
			this._worker.postMessage(response);
		}
	}

	private _nextRequestId(): string {
		return `${++this._requestSeq}`;
	}
}
