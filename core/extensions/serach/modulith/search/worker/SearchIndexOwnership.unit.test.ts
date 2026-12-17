import { type OwnershipChannel, type OwnershipLocks, SearchIndexOwnership } from "./SearchIndexOwnership";
import type { SearchWorkerInMessage, SearchWorkerOutMessage } from "./types";

class FakeLocks implements OwnershipLocks {
	private _held = false;
	private readonly _queue: (() => void)[] = [];

	async request<T>(
		_name: string,
		{ ifAvailable }: { ifAvailable?: boolean },
		callback: (lock: unknown) => Promise<T>,
	) {
		if (this._held && ifAvailable) return await callback(null);
		if (this._held) await new Promise<void>((resolve) => this._queue.push(resolve));
		this._held = true;
		try {
			return await callback({});
		} finally {
			this.releaseOwner();
		}
	}

	releaseOwner(): void {
		this._held = false;
		this._queue.shift()?.();
	}
}

const createBus = () => {
	const channels: OwnershipChannel[] = [];
	return {
		channel: (): OwnershipChannel => {
			const channel: OwnershipChannel = {
				onmessage: null,
				postMessage: (message) => {
					for (const other of channels) {
						if (other !== channel) other.onmessage?.({ data: structuredClone(message) } as MessageEvent);
					}
				},
			};
			channels.push(channel);
			return channel;
		},
		remove: (channel: OwnershipChannel) => channels.splice(channels.indexOf(channel), 1),
	};
};

const flush = () => new Promise((resolve) => setTimeout(resolve));

const init = { type: "init", requestId: "init", tenant: "t", cacheRoot: "c", articleStorageRoot: "a" } as const;
const search = (requestId: string): SearchWorkerInMessage => ({
	type: "searchBatch",
	requestId,
	args: { items: [] },
});

const failedToOpen = { type: "error", requestId: "init", error: { name: "NoModificationAllowedError", message: "" } };

/** `opens` tells whether each attempt to open the index succeeds; a request whose id starts with "slow" is never answered. */
const createWindow = (
	id: string,
	locks: FakeLocks,
	bus: ReturnType<typeof createBus>,
	opens: () => boolean = () => true,
	ownerSilenceMs = 1000,
) => {
	const fromWorker: SearchWorkerOutMessage[] = [];
	const handled: string[] = [];
	const channel = bus.channel();
	const ownership = new SearchIndexOwnership({
		id,
		locks,
		channel,
		postToClient: (message) => fromWorker.push(message),
		handle: async (message, postMessage) => {
			handled.push(message.type === "init" ? "init" : message.requestId);
			if (message.type === "init" && !opens()) postMessage(failedToOpen as SearchWorkerOutMessage);
			else if (!message.requestId.startsWith("slow")) postMessage({ type: "ok", requestId: message.requestId });
		},
		retryDelayMs: 1,
		ownerSilenceMs,
	});
	return { ownership, fromWorker, handled, channel };
};

describe("The search index in several windows", () => {
	test("the first window opens the index and the second does not", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);

		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		expect(first.handled).toEqual(["init"]);
		expect(second.handled).toEqual([]);
		expect(second.fromWorker).toEqual([{ type: "ok", requestId: "init" }]);
	});

	test("a search in the second window is answered by the index of the first", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);
		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		await second.ownership.handleClientMessage(search("s1"));
		await flush();

		expect(first.handled).toEqual(["init", "s1"]);
		expect(first.fromWorker).toEqual([{ type: "ok", requestId: "init" }]);
		expect(second.fromWorker).toContainEqual({ type: "ok", requestId: "s1" });
	});

	test("a search sent before the owner answered waits for it", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		void first.ownership.handleClientMessage(init);
		await flush();
		const second = createWindow("second", locks, bus);
		const silenced = first.channel.onmessage;
		first.channel.onmessage = null;
		void second.ownership.handleClientMessage(init);
		await flush();

		await second.ownership.handleClientMessage(search("s1"));
		first.channel.onmessage = silenced;
		first.channel.postMessage({ kind: "owner-ready", owner: "first" });
		await flush();

		expect(first.handled).toContain("s1");
		expect(second.fromWorker).toContainEqual({ type: "ok", requestId: "s1" });
	});

	test("closing the owner's window moves the index to the next one, which answers what was in flight", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);
		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		first.channel.onmessage = null;
		bus.remove(first.channel);
		await second.ownership.handleClientMessage(search("lost"));
		locks.releaseOwner();
		await flush();

		expect(second.handled).toEqual(["init", "lost"]);
		expect(second.fromWorker.filter((m) => m.type === "ok" && m.requestId === "init")).toHaveLength(1);
		expect(second.fromWorker).toContainEqual({ type: "ok", requestId: "lost" });
	});

	test("a third window sends its requests to the new owner", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);
		const third = createWindow("third", locks, bus);
		for (const window of [first, second, third]) {
			void window.ownership.handleClientMessage(init);
			await flush();
		}
		first.channel.onmessage = null;
		bus.remove(first.channel);
		await third.ownership.handleClientMessage(search("s3"));

		locks.releaseOwner();
		await flush();

		expect(second.handled).toEqual(["init", "s3"]);
		expect(third.fromWorker).toContainEqual({ type: "ok", requestId: "s3" });
	});

	test("a delayed reply cannot settle a request replayed to a new owner", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);
		for (const window of [first, second]) {
			void window.ownership.handleClientMessage(init);
			await flush();
		}
		first.channel.onmessage = null;
		await second.ownership.handleClientMessage(search("replay"));
		const replacement = bus.channel();
		replacement.postMessage({ kind: "owner-ready", owner: "replacement" });

		const reply = { type: "ok", requestId: "replay" } as const;
		first.channel.postMessage({ kind: "reply", from: "first", to: "second", message: reply });
		expect(second.fromWorker).not.toContainEqual(reply);

		replacement.postMessage({ kind: "reply", from: "replacement", to: "second", message: reply });
		expect(second.fromWorker).toContainEqual(reply);
	});

	test("a window that takes the index over from a closed one tells its client to check the index again", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus);
		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		first.channel.onmessage = null;
		bus.remove(first.channel);
		locks.releaseOwner();
		await flush();

		expect(first.fromWorker).not.toContainEqual({ type: "indexReopened" });
		expect(second.fromWorker).toContainEqual({ type: "indexReopened" });
	});

	test("a window whose index does not open lets go of it, and the next window opens it", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const broken = createWindow("broken", locks, bus, () => false);
		const second = createWindow("second", locks, bus);
		await broken.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		await broken.ownership.handleClientMessage(search("s1"));
		await flush();

		expect(broken.fromWorker[0]).toEqual(failedToOpen);
		expect(second.handled).toEqual(["init", "s1"]);
		expect(broken.fromWorker).toContainEqual({ type: "ok", requestId: "s1" });
	});

	test("a reloaded window opens the index once the old worker lets go of its files", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		let attempts = 0;
		const reloaded = createWindow("reloaded", locks, bus, () => ++attempts > 1);

		void reloaded.ownership.handleClientMessage(init);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(reloaded.handled).toEqual(["init", "init"]);
		expect(reloaded.fromWorker).toEqual([{ type: "ok", requestId: "init" }]);
	});

	test("a request in flight to a closed owner fails when this window cannot open the index either", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus, () => false);
		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		first.channel.onmessage = null;
		bus.remove(first.channel);
		await second.ownership.handleClientMessage(search("lost"));
		locks.releaseOwner();
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(second.fromWorker).toContainEqual({ ...failedToOpen, requestId: "lost" });
	});

	test("a request to an owner whose page answers nothing fails instead of waiting forever", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const frozen = createWindow("frozen", locks, bus);
		const second = createWindow("second", locks, bus, undefined, 5);
		void frozen.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		frozen.channel.onmessage = null;
		await second.ownership.handleClientMessage(search("s1"));
		await new Promise((resolve) => setTimeout(resolve, 30));

		expect(second.fromWorker).toContainEqual(expect.objectContaining({ type: "error", requestId: "s1" }));
	});

	test("a request the owner is still working on keeps waiting while the owner is alive", async () => {
		const [locks, bus] = [new FakeLocks(), createBus()];
		const first = createWindow("first", locks, bus);
		const second = createWindow("second", locks, bus, undefined, 5);
		void first.ownership.handleClientMessage(init);
		await flush();
		void second.ownership.handleClientMessage(init);
		await flush();

		await second.ownership.handleClientMessage(search("slow"));
		await new Promise((resolve) => setTimeout(resolve, 30));

		expect(first.handled).toContain("slow");
		expect(second.fromWorker).not.toContainEqual(expect.objectContaining({ requestId: "slow" }));
	});
});
