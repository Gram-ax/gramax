import generateUniqueID from "@core/utils/generateUniqueID";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import serializeError, { type SerializedError } from "@ext/errorHandlers/logic/serializeError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { traced } from "@ext/loggers/opentelemetry";
import {
	isSettled,
	OperationCancelled,
	type OperationDescriptor,
	type OperationEvent,
	type OperationHandle,
	type OperationKind,
	type OperationSettledListener,
	type OperationState,
} from "./Operation";
import OperationWatcher from "./OperationWatcher";

interface Entry {
	key: string;
	state: OperationState;
	controller: AbortController;
}

type Change = Partial<Pick<OperationState, "status" | "progress" | "cancellable" | "error">>;
type Outcome = { status: "done" | "error" | "cancelled"; error: SerializedError | null };

const ID_LENGTH = 12;
const DONE: Outcome = { status: "done", error: null };

const keyOf = (kind: OperationKind, subject: string): string => `${kind}:${subject}`;

const describeFailure = (error: unknown): SerializedError => {
	if (error instanceof DefaultError) return serializeError(error);
	const cause = error instanceof Error ? error : new Error(String(error));
	return serializeError(new DefaultError(null, cause, { errorCode: ErrorCode.CommandFailed }));
};

export default class OperationRegistry {
	private _entries = new Map<string, Entry>();
	private _watchers = new Set<OperationWatcher>();
	private _settledListeners = new Map<string, Set<OperationSettledListener>>();

	async run<T, P>(descriptor: OperationDescriptor, work: (op: OperationHandle<P>) => Promise<T>): Promise<T> {
		const entry = this._open(descriptor);
		let result: T;
		try {
			result = await work(this._handleOf<P>(entry));
		} catch (error) {
			this._settle(entry, this._failure(entry, error), false);
			throw error;
		}
		this._settle(entry, DONE, false);
		return result;
	}

	start<P>(descriptor: OperationDescriptor, work: (op: OperationHandle<P>) => Promise<void>): OperationState<P> {
		const entry = this._open(descriptor);
		void this._runDetached(entry, work, !!descriptor.keepOutcome);
		return entry.state as OperationState<P>;
	}

	find(kind: OperationKind, subject: string): OperationState | null {
		return this._entries.get(keyOf(kind, subject))?.state ?? null;
	}

	get(id: string): OperationState | null {
		return this._byId(id)?.state ?? null;
	}

	cancel(id: string): boolean {
		const entry = this._byId(id);
		if (!entry || isSettled(entry.state.status) || !entry.state.cancellable) return false;
		entry.controller.abort();
		return true;
	}

	forget(id: string): void {
		const entry = this._byId(id);
		if (entry && isSettled(entry.state.status)) this._drop(entry);
	}

	onSettled(kind: OperationKind, subject: string, listener: OperationSettledListener): () => void {
		const key = keyOf(kind, subject);
		const listeners = this._settledListeners.get(key) ?? new Set();
		this._settledListeners.set(key, listeners);
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}

	async *watch(signal?: AbortSignal): AsyncGenerator<OperationEvent, void, void> {
		if (signal?.aborted) return;

		const watcher = new OperationWatcher();
		const wake = () => watcher.wake();
		this._watchers.add(watcher);
		signal?.addEventListener("abort", wake, { once: true });

		try {
			yield this._snapshot();
			while (!signal?.aborted) {
				const operation = watcher.takeUpdate();
				if (operation) yield { type: "update", operation };
				else if (watcher.takeSnapshotRequest()) yield this._snapshot();
				else await watcher.wait();
			}
		} finally {
			this._watchers.delete(watcher);
			signal?.removeEventListener("abort", wake);
		}
	}

	private _open({ kind, subject, cancellable = false }: OperationDescriptor): Entry {
		const key = keyOf(kind, subject);
		const previous = this._entries.get(key);
		if (previous && !isSettled(previous.state.status))
			throw new Error(`Operation "${kind}" is already going for ${subject}`);
		if (previous) this._drop(previous);

		const entry: Entry = {
			key,
			controller: new AbortController(),
			state: {
				id: generateUniqueID(ID_LENGTH),
				kind,
				subject,
				status: "running",
				progress: null,
				seq: 0,
				cancellable,
				error: null,
			},
		};
		this._entries.set(key, entry);
		this._publish(entry.state);
		return entry;
	}

	// An error stays until replaced or forgotten; with `keepOutcome` so does any other end.
	private async _runDetached<P>(
		entry: Entry,
		work: (op: OperationHandle<P>) => Promise<void>,
		keepOutcome: boolean,
	): Promise<void> {
		try {
			await traced(`operation-${entry.state.kind}`, () => work(this._handleOf<P>(entry)));
		} catch (error) {
			const failure = this._failure(entry, error);
			this._settle(entry, failure, keepOutcome || failure.status === "error");
			return;
		}
		this._settle(entry, DONE, keepOutcome);
	}

	private _handleOf<P>(entry: Entry): OperationHandle<P> {
		return {
			id: entry.state.id,
			signal: entry.controller.signal,
			report: (progress) => this._change(entry, { progress }),
			setStatus: (status) => this._change(entry, { status }),
			setCancellable: (cancellable) => this._change(entry, { cancellable }),
		};
	}

	// The work decides by throwing: `OperationCancelled`, or whatever it throws after `cancel` reached its signal,
	// is the cancellation.
	private _failure(entry: Entry, error: unknown): Outcome {
		if (entry.controller.signal.aborted || error instanceof OperationCancelled)
			return { status: "cancelled", error: null };
		return { status: "error", error: describeFailure(error) };
	}

	private _change(entry: Entry, change: Change): void {
		if (isSettled(entry.state.status)) return;
		entry.state = { ...entry.state, ...change, seq: entry.state.seq + 1 };
		this._publish(entry.state);
	}

	private _settle(entry: Entry, outcome: Outcome, keep: boolean): void {
		this._change(entry, { ...outcome, cancellable: false });
		if (!keep) this._drop(entry);
		this._notifySettled(entry);
	}

	private _notifySettled(entry: Entry): void {
		const listeners = this._settledListeners.get(entry.key);
		if (!listeners) return;
		this._settledListeners.delete(entry.key);

		for (const listener of listeners) {
			try {
				traced("operation-settled", () => listener(entry.state));
			} catch {
				// `traced` has recorded it; a listener must not change how the operation ended.
			}
		}
	}

	private _drop(entry: Entry): void {
		this._entries.delete(entry.key);
		for (const watcher of this._watchers) watcher.requestSnapshot();
	}

	private _publish(operation: OperationState): void {
		for (const watcher of this._watchers) watcher.update(operation);
	}

	private _snapshot(): OperationEvent {
		return { type: "snapshot", operations: [...this._entries.values()].map((entry) => entry.state) };
	}

	private _byId(id: string): Entry | undefined {
		for (const entry of this._entries.values()) if (entry.state.id === id) return entry;
		return undefined;
	}
}
