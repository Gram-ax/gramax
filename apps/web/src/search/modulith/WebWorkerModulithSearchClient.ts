import {
	type SearchWorker,
	WorkerModulithSearchClientBase,
	type WorkerModulithSearchClientBaseOptions,
} from "@ext/serach/modulith/search/worker/WorkerModulithSearchClientBase";

const CATALOGS_DB_STARTUP_BUDGET_MS = 500;

export class WebWorkerModulithSearchClient extends WorkerModulithSearchClientBase {
	private constructor(options: WorkerModulithSearchClientBaseOptions) {
		super(options);
	}

	static async create(options: WorkerModulithSearchClientBaseOptions): Promise<WebWorkerModulithSearchClient> {
		const client = new WebWorkerModulithSearchClient({
			...options,
			catalogsDbStartupBudgetMs: CATALOGS_DB_STARTUP_BUDGET_MS,
		});
		// A frozen page freezes its worker too, which would keep the index lock and leave other windows unanswered.
		document.addEventListener("freeze", () => void client.stop());
		return client;
	}

	protected override _createWorker(): SearchWorker {
		const worker = new Worker(new URL("./modulithSearch.web.worker", import.meta.url), {
			type: "module",
		});

		worker.addEventListener("message", (event) => this._handleMessage(event.data));
		worker.addEventListener("error", (event) => this._failAllPending(new Error(event.message)));
		worker.addEventListener("messageerror", () =>
			this._failAllPending(new Error("Unreadable search worker response")),
		);
		return {
			postMessage: worker.postMessage.bind(worker),
			terminate: async () => {
				worker.terminate();
			},
		};
	}
}
