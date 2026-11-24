import watch from "@app/commands/operations/watch";
import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import OperationRegistry from "@core/Operations/OperationRegistry";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import OperationsStore from "./OperationsStore";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

type ReadResult = { done: false; value: Uint8Array } | { done: true; value: undefined };

class FakeConnection {
	private _results: (ReadResult | Error)[] = [];
	private _wake: (() => void) | null = null;

	constructor(readonly signal: AbortSignal) {
		signal.addEventListener("abort", () => this.end());
	}

	get response() {
		return { ok: true, body: { getReader: () => ({ read: () => this._read(), cancel: async () => undefined }) } };
	}

	send(...events: OperationEvent[]): void {
		const lines = events.map((event) => `${JSON.stringify(event)}\n`).join("");
		this._push({ done: false, value: new TextEncoder().encode(lines) });
	}

	end(): void {
		this._push({ done: true, value: undefined });
	}

	fail(): void {
		this._push(new Error("The connection was lost"));
	}

	private _push(result: ReadResult | Error): void {
		this._results.push(result);
		this._wake?.();
	}

	private async _read(): Promise<ReadResult> {
		while (this._results.length === 0) {
			await new Promise<void>((resolve) => {
				this._wake = resolve;
			});
		}
		const result = this._results.shift();
		if (result instanceof Error) throw result;
		return result;
	}
}

const RECONNECT_DELAY_MS = 500;
const fetchMock = FetchService.fetch as jest.Mock;

const operation = (patch: Partial<OperationState> = {}): OperationState => ({
	id: "op-1",
	kind: "publish",
	subject: "docs",
	status: "running",
	progress: null,
	seq: 0,
	cancellable: false,
	error: null,
	...patch,
});

const settle = async () => {
	for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

describe("OperationsStore", () => {
	let connections: FakeConnection[];
	let store: OperationsStore;

	const lastConnection = () => connections[connections.length - 1];

	const receive = async (...events: OperationEvent[]) => {
		lastConnection().send(...events);
		await settle();
	};

	beforeEach(() => {
		jest.useFakeTimers();
		connections = [];
		fetchMock.mockReset();
		fetchMock.mockImplementation(async (...args: unknown[]) => {
			const connection = new FakeConnection(args[6] as AbortSignal);
			connections.push(connection);
			return connection.response;
		});
		store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	describe("the connection", () => {
		test("distinguishes an empty snapshot from a connection that has not answered yet", async () => {
			const leave = store.subscribe(() => undefined);
			await settle();
			expect(store.hasSnapshot).toBe(false);
			await receive({ type: "snapshot", operations: [] });
			expect(store.hasSnapshot).toBe(true);
			leave();
			expect(store.hasSnapshot).toBe(false);
		});

		test("stays closed while nobody is subscribed", async () => {
			await settle();

			expect(fetchMock).not.toHaveBeenCalled();
		});

		test("is one for any number of subscribers", async () => {
			store.subscribe(() => undefined);
			store.subscribe(() => undefined);
			store.subscribe(() => undefined);
			await settle();

			expect(fetchMock).toHaveBeenCalledTimes(1);
		});

		test("asks for operations/watch quietly: a failure opens no error window", async () => {
			store.subscribe(() => undefined);
			await settle();

			const [url, , , , notifyError, , signal] = fetchMock.mock.calls[0];
			expect(url.pathname).toBe("/base/api/operations/watch");
			expect(notifyError).toBe(false);
			expect(signal).toBeInstanceOf(AbortSignal);
		});

		test("is closed by the last subscriber that leaves, not by an earlier one", async () => {
			const first = store.subscribe(() => undefined);
			const second = store.subscribe(() => undefined);
			await settle();

			first();
			expect(lastConnection().signal.aborted).toBe(false);

			second();
			expect(lastConnection().signal.aborted).toBe(true);
		});

		test("is not closed twice by a subscriber that leaves twice", async () => {
			const first = store.subscribe(() => undefined);
			store.subscribe(() => undefined);
			await settle();

			first();
			first();

			expect(lastConnection().signal.aborted).toBe(false);
		});

		test("counts the same listener subscribed twice as two subscribers", async () => {
			const listener = () => undefined;
			const first = store.subscribe(listener);
			store.subscribe(listener);
			await settle();

			first();

			expect(lastConnection().signal.aborted).toBe(false);
		});

		test("is opened again for a subscriber that comes after it was closed", async () => {
			store.subscribe(() => undefined)();
			await settle();

			store.subscribe(() => undefined);
			await settle();

			expect(fetchMock).toHaveBeenCalledTimes(2);
			expect(connections[0].signal.aborted).toBe(true);
			expect(connections[1].signal.aborted).toBe(false);
		});
	});

	describe("the content", () => {
		beforeEach(async () => {
			store.subscribe(() => undefined);
			await settle();
		});

		test("is empty before the first event", () => {
			expect(store.find("publish", "docs")).toBeNull();
		});

		test("is replaced by a snapshot", async () => {
			await receive({
				type: "snapshot",
				operations: [operation(), operation({ id: "op-2", kind: "clone", subject: "api" })],
			});
			expect(store.find("publish", "docs")).toMatchObject({ id: "op-1" });
			expect(store.find("clone", "api")).toMatchObject({ id: "op-2" });

			await receive({ type: "snapshot", operations: [operation({ id: "op-2", kind: "clone", subject: "api" })] });

			expect(store.find("publish", "docs")).toBeNull();
			expect(store.find("clone", "api")).toMatchObject({ id: "op-2" });
		});

		test("follows updates, one operation per kind and subject", async () => {
			await receive({ type: "update", operation: operation({ seq: 1, progress: { step: 1 } }) });
			await receive({ type: "update", operation: operation({ kind: "clone", seq: 1, progress: { step: 5 } }) });
			await receive({ type: "update", operation: operation({ subject: "api", seq: 1, progress: { step: 9 } }) });

			expect(store.find("publish", "docs")).toMatchObject({ progress: { step: 1 } });
			expect(store.find("clone", "docs")).toMatchObject({ progress: { step: 5 } });
			expect(store.find("publish", "api")).toMatchObject({ progress: { step: 9 } });
		});

		test("gives a new operation the place of the previous one with the same key", async () => {
			await receive({ type: "update", operation: operation({ status: "error", seq: 4 }) });
			await receive({ type: "update", operation: operation({ id: "op-2", seq: 0 }) });

			expect(store.find("publish", "docs")).toMatchObject({ id: "op-2", status: "running" });
		});

		test("applies every event of one chunk", async () => {
			await receive(
				{ type: "snapshot", operations: [operation()] },
				{ type: "update", operation: operation({ seq: 1, progress: { step: 1 } }) },
				{ type: "update", operation: operation({ seq: 2, progress: { step: 2 } }) },
			);

			expect(store.find("publish", "docs")).toMatchObject({ seq: 2, progress: { step: 2 } });
		});

		test("keeps the same object for an operation that did not change", async () => {
			await receive({ type: "update", operation: operation({ seq: 3 }) });
			const before = store.find("publish", "docs");

			await receive({ type: "snapshot", operations: [operation({ seq: 3 })] });
			await receive({ type: "update", operation: operation({ seq: 3 }) });

			expect(store.find("publish", "docs")).toBe(before);
			expect(store.find("publish", "docs")).toBe(store.find("publish", "docs"));
		});

		test("is forgotten when the connection is closed", async () => {
			const store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
			const unsubscribe = store.subscribe(() => undefined);
			await settle();
			await receive({ type: "snapshot", operations: [operation()] });

			unsubscribe();

			expect(store.find("publish", "docs")).toBeNull();
		});

		test("is not touched by a connection that was closed", async () => {
			const store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
			store.subscribe(() => undefined)();
			const closed = lastConnection();
			store.subscribe(() => undefined);
			await settle();

			closed.send({ type: "snapshot", operations: [operation()] });
			await settle();

			expect(store.find("publish", "docs")).toBeNull();
		});
	});

	describe("listeners", () => {
		test("are told about every event", async () => {
			const listener = jest.fn();
			store.subscribe(listener);
			await settle();

			await receive({ type: "snapshot", operations: [] });
			await receive({ type: "update", operation: operation() });

			expect(listener).toHaveBeenCalledTimes(2);
		});

		test("are not told anything after they leave", async () => {
			const listener = jest.fn();
			const unsubscribe = store.subscribe(listener);
			store.subscribe(() => undefined);
			await settle();

			unsubscribe();
			await receive({ type: "update", operation: operation() });

			expect(listener).not.toHaveBeenCalled();
		});

		test("that close the store on an event stop the rest of its chunk from being applied", async () => {
			const unsubscribe = store.subscribe(() => unsubscribe());
			await settle();

			await receive({ type: "snapshot", operations: [] }, { type: "update", operation: operation() });

			expect(store.find("publish", "docs")).toBeNull();
		});

		test("see the final state of an operation before it disappears", async () => {
			const seen: (OperationState | null)[] = [];
			store.subscribe(() => seen.push(store.find("publish", "docs")));
			await settle();

			await receive(
				{ type: "update", operation: operation({ seq: 1 }) },
				{ type: "update", operation: operation({ seq: 2, status: "done" }) },
				{ type: "snapshot", operations: [] },
			);

			expect(seen).toEqual([
				expect.objectContaining({ status: "running" }),
				expect.objectContaining({ status: "done" }),
				null,
			]);
		});
	});

	describe("settled listeners", () => {
		test("keep the connection open like any subscriber", async () => {
			const leave = store.onSettled("publish", "docs", () => undefined);
			await settle();
			expect(fetchMock).toHaveBeenCalledTimes(1);

			leave();

			expect(lastConnection().signal.aborted).toBe(true);
		});

		test("are told how an operation the store saw going has ended", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();

			await receive({ type: "update", operation: operation({ seq: 1 }) });
			expect(settled).not.toHaveBeenCalled();

			const failed = operation({ seq: 2, status: "error", error: { message: "no" } as OperationState["error"] });
			await receive({ type: "update", operation: failed });

			expect(settled).toHaveBeenCalledTimes(1);
			expect(settled).toHaveBeenCalledWith(failed);
		});

		test("are told once, however the final state is repeated", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();
			const done = operation({ seq: 2, status: "done" });

			await receive(
				{ type: "update", operation: operation({ seq: 1 }) },
				{ type: "update", operation: done },
				{ type: "update", operation: done },
				{ type: "snapshot", operations: [done] },
				{ type: "snapshot", operations: [] },
			);

			expect(settled).toHaveBeenCalledTimes(1);
		});

		test("are told about a queued operation that ends as well", async () => {
			const settled = jest.fn();
			store.onSettled("clone", "docs", settled);
			await settle();

			await receive(
				{ type: "snapshot", operations: [operation({ kind: "clone", status: "queued" })] },
				{ type: "update", operation: operation({ kind: "clone", seq: 1, status: "cancelled" }) },
			);

			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled" }));
		});

		test("are told when the final state comes in a snapshot", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();

			await receive(
				{ type: "snapshot", operations: [operation()] },
				{ type: "snapshot", operations: [operation({ seq: 3, status: "error" })] },
			);

			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }));
		});

		test("hear nothing about an operation that had ended before the store saw it", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();

			await receive(
				{ type: "snapshot", operations: [operation({ seq: 4, status: "error" })] },
				{ type: "update", operation: operation({ id: "op-2", seq: 1, status: "done" }) },
			);

			expect(settled).not.toHaveBeenCalled();
		});

		test("hear nothing when a going operation leaves a snapshot without its final state", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();

			await receive({ type: "snapshot", operations: [operation()] }, { type: "snapshot", operations: [] });

			expect(settled).not.toHaveBeenCalled();
		});

		test("hear nothing about another kind or another subject", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			await settle();

			await receive(
				{ type: "update", operation: operation({ id: "a", subject: "other", seq: 1 }) },
				{ type: "update", operation: operation({ id: "a", subject: "other", seq: 2, status: "done" }) },
				{ type: "update", operation: operation({ id: "b", kind: "clone", seq: 1 }) },
				{ type: "update", operation: operation({ id: "b", kind: "clone", seq: 2, status: "done" }) },
			);

			expect(settled).not.toHaveBeenCalled();
		});

		test("hear nothing after they leave", async () => {
			const settled = jest.fn();
			const leave = store.onSettled("publish", "docs", settled);
			store.subscribe(() => undefined);
			await settle();
			await receive({ type: "update", operation: operation({ seq: 1 }) });

			leave();
			await receive({ type: "update", operation: operation({ seq: 2, status: "done" }) });

			expect(settled).not.toHaveBeenCalled();
		});

		test("find the final state in the store when they are told", async () => {
			const found: (OperationState | null)[] = [];
			store.onSettled("publish", "docs", () => found.push(store.find("publish", "docs")));
			await settle();

			await receive(
				{ type: "update", operation: operation({ seq: 1 }) },
				{ type: "update", operation: operation({ seq: 2, status: "done" }) },
			);

			expect(found).toEqual([expect.objectContaining({ status: "done" })]);
		});
	});

	describe("a lost connection", () => {
		beforeEach(async () => {
			store.subscribe(() => undefined);
			await settle();
			await receive({ type: "snapshot", operations: [operation()] });
		});

		const expectReconnectAfterPause = async () => {
			await settle();
			expect(fetchMock).toHaveBeenCalledTimes(1);

			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS - 1);
			expect(fetchMock).toHaveBeenCalledTimes(1);

			await jest.advanceTimersByTimeAsync(1);
			expect(fetchMock).toHaveBeenCalledTimes(2);
		};

		test("is opened again after a pause when the stream ends", async () => {
			lastConnection().end();

			await expectReconnectAfterPause();
		});

		test("is opened again after a pause when the stream fails", async () => {
			lastConnection().fail();

			await expectReconnectAfterPause();
		});

		test("keeps being opened while the command refuses or the request fails", async () => {
			fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
			fetchMock.mockRejectedValueOnce(new Error("offline"));
			lastConnection().end();

			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);
			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);
			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);

			expect(fetchMock).toHaveBeenCalledTimes(4);
			expect(connections).toHaveLength(2);
		});

		test("leaves the content as it was until the new connection sends its snapshot", async () => {
			lastConnection().end();
			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);
			expect(store.find("publish", "docs")).toMatchObject({ id: "op-1" });

			await receive({ type: "snapshot", operations: [] });

			expect(store.find("publish", "docs")).toBeNull();
		});

		test("is not opened again once the last subscriber has left", async () => {
			const store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
			fetchMock.mockClear();
			const unsubscribe = store.subscribe(() => undefined);
			await settle();
			lastConnection().end();
			await settle();

			unsubscribe();
			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS * 3);

			expect(fetchMock).toHaveBeenCalledTimes(1);
		});

		test("does not leave a second connection behind when a subscriber returns during the pause", async () => {
			const store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
			fetchMock.mockClear();
			const unsubscribe = store.subscribe(() => undefined);
			await settle();
			lastConnection().end();
			await settle();

			unsubscribe();
			store.subscribe(() => undefined);
			await jest.advanceTimersByTimeAsync(RECONNECT_DELAY_MS * 3);

			expect(fetchMock).toHaveBeenCalledTimes(2);
		});
	});

	describe("fed by the registry through operations/watch", () => {
		let registry: OperationRegistry;
		let statuses: (string | null)[];

		const streamOf = (iterator: AsyncGenerator<string, void, void>) => ({
			read: async (): Promise<ReadResult> => {
				const item = await iterator.next();
				if (item.done === true) return { done: true, value: undefined };
				return { done: false, value: new TextEncoder().encode(item.value) };
			},
			cancel: async () => undefined,
		});

		beforeEach(async () => {
			registry = new OperationRegistry();
			Reflect.set(watch, "_app", { operations: registry, logger: { logError: jest.fn() } });
			fetchMock.mockImplementation(async (...args: unknown[]) => {
				const { iterator } = await watch.do(watch.params(null, {}, undefined, args[6] as AbortSignal));
				return { ok: true, body: { getReader: () => streamOf(iterator) } };
			});
			statuses = [];
			store.subscribe(() => statuses.push(store.find("publish", "docs")?.status ?? null));
			await settle();
		});

		test("shows an attached operation while it goes and drops it once it has ended", async () => {
			let finish!: () => void;
			const running = registry.run({ kind: "publish", subject: "docs" }, async (op) => {
				op.report({ step: 1 });
				await new Promise<void>((resolve) => {
					finish = resolve;
				});
			});
			await settle();
			expect(store.find("publish", "docs")).toMatchObject({ status: "running", progress: { step: 1 } });

			finish();
			await running;
			await settle();

			expect(store.find("publish", "docs")).toBeNull();
			expect(statuses.slice(-2)).toEqual(["done", null]);
		});

		test("keeps the error of a detached operation until the registry forgets it", async () => {
			const { id } = registry.start({ kind: "publish", subject: "docs" }, () => Promise.reject(new Error("no")));
			await settle();
			expect(store.find("publish", "docs")).toMatchObject({ status: "error", error: { message: "no" } });

			registry.forget(id);
			await settle();

			expect(store.find("publish", "docs")).toBeNull();
		});

		test("tells how an attached operation and a detached one have ended", async () => {
			const settled = jest.fn();
			store.onSettled("publish", "docs", settled);
			store.onSettled("clone", "docs", settled);
			let finish!: () => void;
			let fail!: (error: Error) => void;
			const attached = registry.run({ kind: "publish", subject: "docs" }, async () => {
				await new Promise<void>((resolve) => {
					finish = resolve;
				});
			});
			registry.start({ kind: "clone", subject: "docs" }, async () => {
				await new Promise<void>((_, reject) => {
					fail = reject;
				});
			});
			await settle();

			finish();
			await attached;
			fail(new Error("no"));
			await settle();

			expect(settled.mock.calls.map(([state]) => [state.kind, state.status, state.error?.message])).toEqual([
				["publish", "done", undefined],
				["clone", "error", "no"],
			]);
		});

		test("ends the watch of the registry when the last subscriber leaves", async () => {
			const store = new OperationsStore(new ApiUrlCreator("/base"), RECONNECT_DELAY_MS);
			const watching = jest.spyOn(registry, "watch");
			const unsubscribe = store.subscribe(() => undefined);
			await settle();
			const events = watching.mock.results[0].value as AsyncGenerator<OperationEvent, void, void>;

			unsubscribe();
			await settle();

			expect(await events.next()).toEqual({ done: true, value: undefined });
		});
	});
});
