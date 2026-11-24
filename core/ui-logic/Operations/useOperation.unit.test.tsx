import type PageDataContext from "@core/Context/PageDataContext";
import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import FetchService from "@core-ui/ApiServices/FetchService";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import useOperation from "./useOperation";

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

const wrapper = ({ children }: { children: ReactNode }) => (
	<PageDataContextContext.Provider value={{ conf: { basePath: "/base" } } as PageDataContext}>
		{children}
	</PageDataContextContext.Provider>
);

describe("useOperation", () => {
	let connections: ReturnType<typeof openConnection>[];

	const receive = async (event: OperationEvent) => {
		await act(async () => {
			connections[connections.length - 1].send(event);
			for (let turn = 0; turn < 20; turn++) await Promise.resolve();
		});
	};

	beforeEach(() => {
		connections = [];
		fetchMock.mockReset();
		fetchMock.mockImplementation(async (...args: unknown[]) => {
			const connection = openConnection(args[6] as AbortSignal);
			connections.push(connection);
			return connection.response;
		});
	});

	test("answers null until the operation is known, then follows it", async () => {
		const { result, unmount } = renderHook(() => useOperation("publish", "docs"), { wrapper });
		expect(result.current).toBeNull();

		await receive({ type: "snapshot", operations: [operation({ seq: 1, progress: { step: 1 } })] });
		expect(result.current).toMatchObject({ status: "running", progress: { step: 1 } });

		await receive({ type: "update", operation: operation({ seq: 2, progress: { step: 2 } }) });
		expect(result.current).toMatchObject({ progress: { step: 2 } });

		await receive({ type: "snapshot", operations: [] });
		expect(result.current).toBeNull();
		unmount();
	});

	test("does not answer with the operation of another key", async () => {
		const { result, unmount } = renderHook(() => useOperation("clone", "docs"), { wrapper });

		await receive({ type: "snapshot", operations: [operation(), operation({ kind: "clone", subject: "api" })] });

		expect(result.current).toBeNull();
		unmount();
	});

	test("does not render again for an event that changes nothing for its operation", async () => {
		let renders = 0;
		const { result, unmount } = renderHook(
			() => {
				renders++;
				return useOperation("publish", "docs");
			},
			{ wrapper },
		);
		await receive({ type: "snapshot", operations: [operation({ seq: 1 })] });
		const held = result.current;
		const rendersBefore = renders;

		await receive({ type: "update", operation: operation({ id: "op-2", kind: "clone", subject: "api" }) });
		await receive({ type: "snapshot", operations: [operation({ seq: 1 })] });

		expect(result.current).toBe(held);
		expect(renders).toBe(rendersBefore);
		unmount();
	});

	test("shares one connection between every hook of the window and closes it with the last one", async () => {
		const first = renderHook(() => useOperation("publish", "docs"), { wrapper });
		const second = renderHook(() => useOperation("clone", "docs"), { wrapper });
		await receive({ type: "snapshot", operations: [operation(), operation({ id: "op-2", kind: "clone" })] });

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0].pathname).toBe("/base/api/operations/watch");
		expect(first.result.current).toMatchObject({ id: "op-1" });
		expect(second.result.current).toMatchObject({ id: "op-2" });

		first.unmount();
		expect(connections[0].signal.aborted).toBe(false);

		second.unmount();
		expect(connections[0].signal.aborted).toBe(true);
	});

	test("watches nothing without a subject and opens the stream once it has one", async () => {
		const { result, rerender, unmount } = renderHook(({ subject }) => useOperation("clone", subject), {
			wrapper,
			initialProps: { subject: null as string | null },
		});

		expect(result.current).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();

		rerender({ subject: "docs" });
		await receive({ type: "snapshot", operations: [operation({ kind: "clone" })] });

		expect(result.current).toMatchObject({ id: "op-1" });

		rerender({ subject: null });

		expect(result.current).toBeNull();
		expect(connections[0].signal.aborted).toBe(true);
		unmount();
	});

	test("follows the new key when its arguments change", async () => {
		const { result, rerender, unmount } = renderHook(({ subject }) => useOperation("publish", subject), {
			wrapper,
			initialProps: { subject: "docs" },
		});
		await receive({ type: "snapshot", operations: [operation(), operation({ id: "op-2", subject: "api" })] });
		expect(result.current).toMatchObject({ id: "op-1" });

		rerender({ subject: "api" });

		expect(result.current).toMatchObject({ id: "op-2" });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		unmount();
	});
});
