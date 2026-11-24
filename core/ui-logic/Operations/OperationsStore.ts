import {
	isSettled,
	type OperationEvent,
	type OperationKind,
	type OperationSettledListener,
	type OperationState,
} from "@core/Operations/Operation";
import { readNDJson } from "@core/utils/readNDJson";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";

const RECONNECT_DELAY_MS = 2000;

type Subscription = { listener: () => void };
type SettledSubscription = { listener: OperationSettledListener };

const keyOf = (kind: OperationKind, subject: string): string => `${kind}:${subject}`;

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
	new Promise((resolve) => {
		const finish = () => {
			clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		};
		const timer = setTimeout(finish, ms);
		signal.addEventListener("abort", finish);
	});

/** The operations of the application as this window sees them, fed by one `operations/watch` stream. */
export default class OperationsStore {
	private _operations = new Map<string, OperationState>();
	private _hasSnapshot = false;
	private _subscriptions = new Set<Subscription>();
	private _settledSubscriptions = new Map<string, Set<SettledSubscription>>();
	private _connection: AbortController | null = null;

	constructor(
		private readonly _apiUrlCreator: ApiUrlCreator,
		private readonly _reconnectDelayMs = RECONNECT_DELAY_MS,
	) {}

	subscribe = (listener: () => void): (() => void) => {
		const subscription: Subscription = { listener };
		this._subscriptions.add(subscription);
		if (this._subscriptions.size === 1) this._open();

		return () => {
			if (!this._subscriptions.delete(subscription)) return;
			if (this._subscriptions.size === 0) this._close();
		};
	};

	get hasSnapshot(): boolean {
		return this._hasSnapshot;
	}

	find(kind: OperationKind, subject: string): OperationState | null {
		return this._operations.get(keyOf(kind, subject)) ?? null;
	}

	/** The listener hears the final state of every operation this store saw going; it holds the stream open. */
	onSettled(kind: OperationKind, subject: string, listener: OperationSettledListener): () => void {
		const key = keyOf(kind, subject);
		const subscription: SettledSubscription = { listener };
		const subscriptions = this._settledSubscriptions.get(key) ?? new Set();
		this._settledSubscriptions.set(key, subscriptions);
		subscriptions.add(subscription);
		const disconnect = this.subscribe(() => undefined);

		return () => {
			subscriptions.delete(subscription);
			if (subscriptions.size === 0) this._settledSubscriptions.delete(key);
			disconnect();
		};
	}

	private _open(): void {
		this._connection = new AbortController();
		void this._watch(this._connection.signal);
	}

	private _close(): void {
		this._connection.abort();
		this._connection = null;
		this._operations = new Map();
		this._hasSnapshot = false;
	}

	private async _watch(signal: AbortSignal): Promise<void> {
		while (!signal.aborted) {
			await this._follow(signal);
			if (!signal.aborted) await pause(this._reconnectDelayMs, signal);
		}
	}

	private async _follow(signal: AbortSignal): Promise<void> {
		try {
			const response = await FetchService.fetch<unknown>(
				this._apiUrlCreator.getOperationsWatchUrl(),
				undefined,
				undefined,
				undefined,
				false,
				undefined,
				signal,
			);
			if (!response.ok) return;

			for await (const event of readNDJson<OperationEvent>(response.body.getReader(), signal)) {
				if (signal.aborted) return;
				this._apply(event);
			}
		} catch {
			// A lost stream and a closed one end here alike; `_watch` tells them apart by the signal.
		}
	}

	private _apply(event: OperationEvent): void {
		if (event.type === "snapshot") this._hasSnapshot = true;
		const incoming = event.type === "snapshot" ? event.operations : [event.operation];
		const settled = incoming.filter((it) => this._settles(it));

		if (event.type === "snapshot") this._operations = new Map(event.operations.map((it) => this._entryOf(it)));
		else this._operations.set(...this._entryOf(event.operation));

		for (const operation of settled) this._tellSettled(operation);
		for (const { listener } of [...this._subscriptions]) listener();
	}

	private _settles(operation: OperationState): boolean {
		const held = this._operations.get(keyOf(operation.kind, operation.subject));
		return !!held && held.id === operation.id && !isSettled(held.status) && isSettled(operation.status);
	}

	private _tellSettled(operation: OperationState): void {
		const subscriptions = this._settledSubscriptions.get(keyOf(operation.kind, operation.subject));
		for (const { listener } of [...(subscriptions ?? [])]) listener(operation);
	}

	// An event that repeats what the store holds keeps the held object: `useOperation` compares by identity.
	private _entryOf(operation: OperationState): [string, OperationState] {
		const key = keyOf(operation.kind, operation.subject);
		const held = this._operations.get(key);
		const isNews = !held || held.id !== operation.id || held.seq < operation.seq;
		return [key, isNews ? operation : held];
	}
}
