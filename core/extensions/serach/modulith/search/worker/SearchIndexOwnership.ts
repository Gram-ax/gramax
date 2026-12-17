import type {
	SearchWorkerInitInMessage,
	SearchWorkerInMessage,
	SearchWorkerOutMessage,
	SearchWorkerResultErrorOutMessage,
} from "@ext/serach/modulith/search/worker/types";
import { createSimpleError } from "@ext/serach/modulith/utils/SimpleError";

const LOCK_NAME = "gramax-search-index";
export const SEARCH_INDEX_CHANNEL = "gramax-search-index";

type PostToClient = (message: SearchWorkerOutMessage, transfer?: Transferable[]) => void;
type RequestMessage = Exclude<SearchWorkerInMessage, SearchWorkerInitInMessage | { type: "fs" }>;

type ChannelMessage =
	| { kind: "who-owns" }
	| { kind: "owner-ready"; owner: string }
	| { kind: "request"; from: string; message: RequestMessage }
	| { kind: "reply"; from: string; to: string; message: SearchWorkerOutMessage };

export interface OwnershipChannel {
	postMessage(message: ChannelMessage): void;
	onmessage: ((event: MessageEvent<ChannelMessage>) => void) | null;
}

export interface OwnershipLocks {
	request<T>(
		name: string,
		options: { ifAvailable?: boolean },
		callback: (lock: unknown | null) => Promise<T> | T,
	): Promise<T>;
}

export interface SearchIndexOwnershipArgs {
	id: string;
	locks: OwnershipLocks;
	channel: OwnershipChannel;
	postToClient: PostToClient;
	handle: (message: SearchWorkerInMessage, postMessage: PostToClient) => Promise<void>;
	/** The pause before the index is opened again after it failed to open. */
	retryDelayMs?: number;
	/** How long a follower waits for the owner to give a sign of life before it fails its requests. */
	ownerSilenceMs?: number;
}

const untilWorkerEnds = () => new Promise<void>(() => {});
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// A reloaded tab gets the lock before the old worker lets go of the index files.
const OPEN_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;
// A window that could not open the index lets the others try before it asks for the lock again.
const TAKEOVER_RETRY_FACTOR = 10;
// A live owner answers "who-owns" at once, even while busy; a frozen or cached page answers nothing and keeps the lock.
const OWNER_SILENCE_MS = 3000;

/**
 * OPFS gives a file to one worker at a time, and each window has its own search worker. The worker that gets the lock
 * opens the index; the others send it their requests and take over, in lock order, when its window closes. A request
 * in flight when that happens goes again: all of them can be repeated.
 */
export class SearchIndexOwnership {
	private readonly _inFlight = new Map<string, RequestMessage>();
	private _isOwner = false;
	private _owner: string | undefined;
	private _init: SearchWorkerInitInMessage | undefined;
	private _clientAnsweredInit = false;
	private readonly _retryDelayMs: number;
	private readonly _ownerSilenceMs: number;
	private _ownerProbe: ReturnType<typeof setTimeout> | undefined;
	private _ownerAnswered = false;

	constructor(private readonly _args: SearchIndexOwnershipArgs) {
		this._retryDelayMs = _args.retryDelayMs ?? RETRY_DELAY_MS;
		this._ownerSilenceMs = _args.ownerSilenceMs ?? OWNER_SILENCE_MS;
		_args.channel.onmessage = (event) => this._onChannelMessage(event.data);
	}

	async handleClientMessage(message: SearchWorkerInMessage): Promise<void> {
		if (message.type === "fs") return await this._args.handle(message, this._args.postToClient);
		if (message.type === "init") return await this._start(message);
		if (this._isOwner) return await this._args.handle(message, this._args.postToClient);

		this._inFlight.set(message.requestId, message);
		if (this._owner) this._forward(message);
		this._probeOwner();
	}

	private async _start(init: SearchWorkerInitInMessage): Promise<void> {
		this._init = init;
		const { locks } = this._args;
		await locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
			if (!lock) return this._follow();
			// Leaving the callback releases the lock: a window that cannot open the index must not keep it from others.
			if (await this._takeOver()) await untilWorkerEnds();
		});
	}

	private _follow(): void {
		this._answerInit({ type: "ok", requestId: this._init.requestId });
		this._args.channel.postMessage({ kind: "who-owns" });
		this._waitForIndex();
	}

	private _waitForIndex(): void {
		void this._args.locks.request(LOCK_NAME, {}, async () => {
			if (await this._takeOver()) await untilWorkerEnds();
			else setTimeout(() => this._waitForIndex(), this._retryDelayMs * TAKEOVER_RETRY_FACTOR);
		});
	}

	private async _takeOver(): Promise<boolean> {
		const tookOverFromAnother = this._clientAnsweredInit;
		const failure = await this._openIndex();
		if (failure) {
			this._answerInit(failure);
			this._failInFlight(failure);
			return false;
		}
		this._answerInit({ type: "ok", requestId: this._init.requestId });
		this._isOwner = true;
		this._owner = this._args.id;
		if (tookOverFromAnother) this._args.postToClient({ type: "indexReopened" });
		const waiting = [...this._inFlight.values()];
		this._inFlight.clear();
		for (const message of waiting) void this._args.handle(message, this._args.postToClient);
		this._announce();
		return true;
	}

	/** The failure of the last attempt, or nothing once the index is open. */
	private async _openIndex(): Promise<SearchWorkerResultErrorOutMessage | undefined> {
		const failures: SearchWorkerResultErrorOutMessage[] = [];
		for (let attempt = 0; attempt < OPEN_ATTEMPTS; attempt++) {
			if (attempt) await sleep(this._retryDelayMs * attempt);
			await this._args.handle(this._init, (message) => {
				if (message.type === "fs") this._args.postToClient(message);
				else if (message.type === "error") failures.push(message);
			});
			if (failures.length === attempt) return;
		}
		return failures.at(-1);
	}

	/** While requests wait, asks the owner for a sign of life; with none in time they fail instead of waiting forever. */
	private _probeOwner(): void {
		if (this._ownerProbe) return;
		this._ownerAnswered = false;
		this._args.channel.postMessage({ kind: "who-owns" });
		this._ownerProbe = setTimeout(() => {
			this._ownerProbe = undefined;
			if (this._isOwner || !this._inFlight.size) return;
			if (this._ownerAnswered) return this._probeOwner();
			const error = createSimpleError(new Error("No search index owner answered"));
			this._failInFlight({ type: "error", requestId: "", error });
		}, this._ownerSilenceMs);
	}

	/** The owner this window sent its requests to is gone or silent, and this window could not take its place. */
	private _failInFlight(failure: SearchWorkerResultErrorOutMessage): void {
		this._owner = undefined;
		const waiting = [...this._inFlight.keys()];
		this._inFlight.clear();
		for (const requestId of waiting) this._args.postToClient({ ...failure, requestId });
	}

	// A follower that took over has answered its init already; the client only waits for the first answer.
	private _answerInit(message: SearchWorkerOutMessage): void {
		if (message.type !== "fs") {
			if (this._clientAnsweredInit) return;
			this._clientAnsweredInit = true;
		}
		this._args.postToClient(message);
	}

	private _announce(): void {
		this._args.channel.postMessage({ kind: "owner-ready", owner: this._args.id });
	}

	private _forward(message: RequestMessage): void {
		this._args.channel.postMessage({ kind: "request", from: this._args.id, message });
	}

	private _onChannelMessage(data: ChannelMessage): void {
		switch (data.kind) {
			case "who-owns":
				if (this._isOwner) this._announce();
				return;
			case "owner-ready":
				this._ownerAnswered = true;
				if (this._isOwner || this._owner === data.owner) return;
				this._owner = data.owner;
				for (const message of this._inFlight.values()) this._forward(message);
				return;
			case "request":
				if (!this._isOwner) return;
				void this._args.handle(data.message, (message) =>
					this._args.channel.postMessage({ kind: "reply", from: this._args.id, to: data.from, message }),
				);
				return;
			case "reply":
				if (!this._isOwner && data.to === this._args.id && data.from === this._owner)
					this._onReply(data.message);
				return;
		}
	}

	private _onReply(message: SearchWorkerOutMessage): void {
		this._ownerAnswered = true;
		// The owner tells only its own client that it reopened the index
		if (message.type === "fs" || message.type === "indexReopened" || !this._inFlight.has(message.requestId)) return;
		if (message.type !== "progress") this._inFlight.delete(message.requestId);
		this._args.postToClient(message);
	}
}
