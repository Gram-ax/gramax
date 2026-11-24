import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import OperationsStore from "@core-ui/Operations/OperationsStore";
import watchRevivedPublish from "./watchRevivedPublish";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

type ReadResult = { done: false; value: Uint8Array } | { done: true; value: undefined };

const fetchMock = FetchService.fetch as jest.Mock;

const openConnection = (signal: AbortSignal) => {
	const results: ReadResult[] = [];
	let wake: (() => void) | null = null;
	const push = (result: ReadResult) => {
		results.push(result);
		wake?.();
	};
	const read = async (): Promise<ReadResult> => {
		while (results.length === 0) {
			await new Promise<void>((resolve) => {
				wake = resolve;
			});
		}
		return results.shift();
	};
	signal.addEventListener("abort", () => push({ done: true, value: undefined }));

	return {
		signal,
		response: { ok: true, body: { getReader: () => ({ read, cancel: async () => undefined }) } },
		send: (event: OperationEvent) =>
			push({ done: false, value: new TextEncoder().encode(`${JSON.stringify(event)}\n`) }),
	};
};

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

describe("watchRevivedPublish", () => {
	let connections: ReturnType<typeof openConnection>[];
	let store: OperationsStore;
	let publishedHere: boolean;
	let onSettled: jest.Mock;

	const receive = async (event: OperationEvent) => {
		connections[connections.length - 1].send(event);
		await settle();
	};

	const watch = () =>
		watchRevivedPublish(store, { subject: "docs", isPublishedHere: () => publishedHere }, onSettled);

	beforeEach(() => {
		connections = [];
		publishedHere = false;
		onSettled = jest.fn();
		fetchMock.mockReset();
		fetchMock.mockImplementation(async (...args: unknown[]) => {
			const connection = openConnection(args[6] as AbortSignal);
			connections.push(connection);
			return connection.response;
		});
		store = new OperationsStore(new ApiUrlCreator("/base"));
	});

	test("tells how a publish found going in a reloaded window has ended", async () => {
		const stop = watch();
		await settle();

		await receive({ type: "snapshot", operations: [operation({ seq: 5 })] });
		expect(onSettled).not.toHaveBeenCalled();

		await receive({ type: "update", operation: operation({ seq: 6, status: "done" }) });

		expect(onSettled).toHaveBeenCalledTimes(1);
		expect(onSettled).toHaveBeenCalledWith(expect.objectContaining({ id: "op-1", status: "done" }));
		stop();
	});

	test("tells the error such a publish ended with", async () => {
		const stop = watch();
		await settle();
		await receive({ type: "snapshot", operations: [operation()] });

		const error = { message: "declined" } as OperationState["error"];
		await receive({ type: "update", operation: operation({ seq: 1, status: "error", error }) });

		expect(onSettled).toHaveBeenCalledWith(expect.objectContaining({ status: "error", error }));
		stop();
	});

	test("keeps silent about a publish this window started: its command answers", async () => {
		const stop = watch();
		await settle();
		await receive({ type: "snapshot", operations: [] });

		publishedHere = true;
		await receive({ type: "update", operation: operation() });
		await receive({ type: "update", operation: operation({ seq: 1, status: "done" }) });

		expect(onSettled).not.toHaveBeenCalled();
		stop();
	});

	test("keeps silent about its own publish when the command answers before the operation ends", async () => {
		const stop = watch();
		await settle();
		publishedHere = true;
		await receive({ type: "update", operation: operation() });

		publishedHere = false;
		await receive({ type: "update", operation: operation({ seq: 1, status: "error" }) });

		expect(onSettled).not.toHaveBeenCalled();
		stop();
	});

	test("tells apart a publish that was already going when the watch began", async () => {
		const hold = store.subscribe(() => undefined);
		await settle();
		await receive({ type: "snapshot", operations: [operation()] });

		const stop = watch();
		await receive({ type: "update", operation: operation({ seq: 1, status: "done" }) });

		expect(onSettled).toHaveBeenCalledTimes(1);
		stop();
		hold();
	});

	test("treats every publish on its own: a revived one, then one of this window", async () => {
		const stop = watch();
		await settle();
		await receive({ type: "snapshot", operations: [operation()] });
		await receive({ type: "update", operation: operation({ seq: 1, status: "done" }) });
		await receive({ type: "snapshot", operations: [] });

		publishedHere = true;
		await receive({ type: "update", operation: operation({ id: "op-2" }) });
		await receive({ type: "update", operation: operation({ id: "op-2", seq: 1, status: "done" }) });

		expect(onSettled).toHaveBeenCalledTimes(1);
		stop();
	});

	test("keeps silent about an operation that had ended before the window saw it", async () => {
		const stop = watch();
		await settle();

		await receive({ type: "snapshot", operations: [operation({ seq: 2, status: "error" })] });

		expect(onSettled).not.toHaveBeenCalled();
		stop();
	});

	test("keeps silent about a publish of another catalog", async () => {
		const stop = watch();
		await settle();

		await receive({ type: "snapshot", operations: [operation({ subject: "other" })] });
		await receive({ type: "update", operation: operation({ subject: "other", seq: 1, status: "done" }) });

		expect(onSettled).not.toHaveBeenCalled();
		stop();
	});

	test("lets go of the stream when it stops", async () => {
		const stop = watch();
		await settle();
		await receive({ type: "snapshot", operations: [operation()] });

		stop();

		expect(connections[0].signal.aborted).toBe(true);
	});
});
