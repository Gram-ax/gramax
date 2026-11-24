import { SemaphoreLock } from "@ics/article-search-utils";

export interface PoolWorker {
	terminate(): Promise<void>;
	addEventListener(type: "error", listener: (ev: unknown) => void): void;
	removeEventListener(type: "error", listener: (ev: unknown) => void): void;
}

export class WorkerPool<TWorker extends PoolWorker> {
	private readonly _lock: SemaphoreLock;
	private _workerTimers: Map<TWorker, NodeJS.Timeout | null> = new Map();
	private _idleWorkers: TWorker[] = [];
	private readonly _taskCounts = new Map<TWorker, number>();

	/**
	 * @param _idleTimeoutMs an idle worker is terminated after this long; `Infinity` keeps it
	 * @param maxTasksPerWorker a worker is replaced after this many tasks, which frees whatever its heap has kept
	 */
	constructor(
		maxWorkers: number,
		private readonly _idleTimeoutMs: number,
		private readonly _createWorker: () => TWorker | Promise<TWorker>,
		private readonly _maxTasksPerWorker = Number.POSITIVE_INFINITY,
	) {
		this._lock = new SemaphoreLock(maxWorkers);
	}

	async run<T>(task: (worker: TWorker) => T | Promise<T>, taskTimeoutMs?: number): Promise<T> {
		const release = await this._lock.lock();

		let worker: TWorker;

		if (this._idleWorkers.length > 0) {
			// Taking idle worker and stopping its terminate timer
			worker = this._idleWorkers.pop()!;
			const timeout = this._workerTimers.get(worker);
			if (timeout) clearTimeout(timeout);
			this._workerTimers.set(worker, null);
		} else {
			// Creating new worker
			worker = await this._createWorker();
			this._workerTimers.set(worker, null);
		}

		let failed = false;
		let rejectOnFailure: ((reason: unknown) => void) | undefined;
		const fail = (reason: unknown) => {
			if (failed) return;
			failed = true;
			rejectOnFailure?.(reason);
			void this._terminateWorker(worker);
		};

		const onWorkerError = (event: unknown) =>
			fail(new Error("Worker crashed while handling task", { cause: event }));
		worker.addEventListener("error", onWorkerError);

		const taskTimeout =
			taskTimeoutMs != null
				? setTimeout(() => fail(new Error(`Worker task timed out after ${taskTimeoutMs}ms`)), taskTimeoutMs)
				: undefined;

		try {
			return await Promise.race([
				task(worker),
				new Promise<T>((_resolve, reject) => {
					rejectOnFailure = reject;
				}),
			]);
		} finally {
			if (taskTimeout) clearTimeout(taskTimeout);
			worker.removeEventListener("error", onWorkerError);

			const tasks = (this._taskCounts.get(worker) ?? 0) + 1;
			if (!failed && tasks >= this._maxTasksPerWorker) {
				void this._terminateWorker(worker);
			} else if (!failed) {
				this._taskCounts.set(worker, tasks);
				this._workerTimers.set(worker, this._startIdleTimer(worker));
				this._idleWorkers.push(worker);
			}

			release();
		}
	}

	async terminate() {
		for (const [worker, timeout] of this._workerTimers) {
			if (timeout) clearTimeout(timeout);
			await worker.terminate();
		}

		this._workerTimers.clear();
		this._taskCounts.clear();
		this._idleWorkers = [];
	}

	private _startIdleTimer(worker: TWorker): NodeJS.Timeout | null {
		// setTimeout takes Infinity for 1 ms
		if (!Number.isFinite(this._idleTimeoutMs)) return null;
		return setTimeout(() => void this._terminateWorker(worker), this._idleTimeoutMs);
	}

	private async _terminateWorker(worker: TWorker) {
		if (!this._workerTimers.has(worker)) return;

		const timeout = this._workerTimers.get(worker);
		if (timeout) clearTimeout(timeout);

		await worker.terminate();
		this._workerTimers.delete(worker);
		this._taskCounts.delete(worker);
		this._idleWorkers = this._idleWorkers.filter((x) => x !== worker);
	}
}
