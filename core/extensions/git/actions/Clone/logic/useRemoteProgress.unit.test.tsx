import type PageDataContext from "@core/Context/PageDataContext";
import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import FetchService from "@core-ui/ApiServices/FetchService";
import { snapshot } from "@core-ui/AppBusy";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import useRemoteProgress, { watchedCloneSubject } from "@ext/git/actions/Clone/logic/useRemoteProgress";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { act, renderHook } from "@testing-library/react";
import { type ReactNode, useSyncExternalStore } from "react";

const mockPushPath = jest.fn();
const mockLocation = new EventTarget();
let mockPath = "/";

const mockSubscribe = (callback: () => void) => {
	mockLocation.addEventListener("change", callback);
	return () => mockLocation.removeEventListener("change", callback);
};

const mockUseRouter = () => ({ path: useSyncExternalStore(mockSubscribe, () => mockPath), pushPath: mockPushPath });

jest.mock("@core/Api/useRouter", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	useRouter: () => mockUseRouter(),
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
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

// Via snapshot rather than window.appBusy: that bridge (AppBusyDebug) is an e2e contract and is
// not imported here.
const cloneHolds = () => snapshot().counts.clone ?? 0;

const cloneOf = (catalogName: string, patch: Partial<OperationState> = {}): OperationState => ({
	id: `clone-${catalogName}`,
	kind: "clone",
	subject: watchedCloneSubject("/workspace", catalogName),
	status: "running",
	progress: null,
	seq: 0,
	cancellable: false,
	error: null,
	...patch,
});

const receiving = (received: number, total: number): RemoteProgress => ({
	type: "chunkedTransfer",
	data: {
		id: 7,
		bytes: 2048,
		downloadSpeedBytes: 512,
		transfer: { type: "receivingObjects", data: { received, indexed: 0, total } },
	},
});

const wrapper = ({ children }: { children: ReactNode }) => (
	<PageDataContextContext.Provider value={{ conf: { basePath: "/clone-progress" } } as PageDataContext}>
		{children}
	</PageDataContextContext.Provider>
);

describe("useRemoteProgress", () => {
	let connections: ReturnType<typeof openConnection>[];
	let refreshPage: jest.Mock;
	let setIsCancel: jest.Mock;

	const turn = async () => {
		await act(async () => {
			for (let i = 0; i < 20; i++) await Promise.resolve();
		});
	};

	const receive = async (event: OperationEvent) => {
		connections[connections.length - 1].send(event);
		await turn();
	};

	const update = (operation: OperationState) => receive({ type: "update", operation });

	type Props = { redirectOnClone?: string; cloneCancelDisabled?: boolean; onDone?: () => void };

	const render = ({ redirectOnClone = null, cloneCancelDisabled = false, onDone }: Props = {}) =>
		renderHook(() => useRemoteProgress("docs", redirectOnClone, cloneCancelDisabled, setIsCancel, onDone), {
			wrapper,
		});

	const renderStarted = async (props?: Props) => {
		const hook = render(props);
		act(() => hook.result.current.start());
		await turn();
		return hook;
	};

	beforeEach(() => {
		connections = [];
		mockPath = "/";
		mockPushPath.mockReset();
		setIsCancel = jest.fn();
		refreshPage = jest.fn().mockResolvedValue(undefined);
		(globalThis as unknown as { refreshPage: unknown }).refreshPage = refreshPage;
		fetchMock.mockReset();
		fetchMock.mockImplementation(async (...args: unknown[]) => {
			const connection = openConnection(args[6] as AbortSignal);
			connections.push(connection);
			return connection.response;
		});
	});

	afterEach(() => {
		expect(cloneHolds()).toBe(0);
	});

	describe("a clone that ended before the card subscribed", () => {
		test("keeps the loader until the missing operation's page has been refreshed", async () => {
			let finishRefresh: () => void;
			refreshPage.mockImplementation(
				() =>
					new Promise<void>((resolve) => {
						finishRefresh = resolve;
					}),
			);
			const { result, unmount } = await renderStarted();
			expect(refreshPage).not.toHaveBeenCalled();
			await receive({ type: "snapshot", operations: [] });
			expect(refreshPage).toHaveBeenCalledTimes(1);
			expect(result.current.isCloning).toBe(true);
			await update(cloneOf("other"));
			expect(refreshPage).toHaveBeenCalledTimes(1);
			await act(async () => finishRefresh());
			expect(result.current.isCloning).toBe(false);
			expect(cloneHolds()).toBe(0);
			unmount();
		});

		test("keeps tracking a recovery that arrives while the page refresh is pending", async () => {
			let finishRefresh: () => void;
			refreshPage.mockImplementation(
				() =>
					new Promise<void>((resolve) => {
						finishRefresh = resolve;
					}),
			);
			const onDone = jest.fn();
			const { result, unmount } = await renderStarted({ onDone });
			await receive({ type: "snapshot", operations: [] });
			await update(cloneOf("docs", { kind: "recover" }));
			await act(async () => finishRefresh());
			expect(result.current.isCloning).toBe(true);
			await update(cloneOf("docs", { kind: "recover", status: "done", seq: 1 }));
			expect(onDone).toHaveBeenCalledTimes(1);
			expect(result.current.isCloning).toBe(false);
			unmount();
		});

		test("reconciles a late card against a snapshot already held by another subscriber", async () => {
			const first = await renderStarted();
			await receive({ type: "snapshot", operations: [cloneOf("docs")] });
			const second = renderHook(() => useRemoteProgress("removed", null, false, setIsCancel), { wrapper });
			act(() => second.result.current.start());
			await turn();
			expect(refreshPage).toHaveBeenCalledTimes(1);
			expect(second.result.current.isCloning).toBe(false);
			second.unmount();
			first.unmount();
		});
	});

	describe("what the card draws", () => {
		test("nothing is watched and nothing is requested until the clone is started", async () => {
			const { result, unmount } = render();
			await turn();

			expect(result.current).toMatchObject({ isCloning: false, progress: null, error: null });
			expect(fetchMock).not.toHaveBeenCalled();
			unmount();
		});

		test("it follows the stream of operations: no request asks for the progress of the clone", async () => {
			const { unmount } = await renderStarted();
			await update(cloneOf("docs", { seq: 1, progress: receiving(3, 10) }));
			await update(cloneOf("docs", { seq: 2, progress: receiving(6, 10) }));

			expect(fetchMock.mock.calls.map(([url]) => url.pathname)).toEqual(["/clone-progress/api/operations/watch"]);
			unmount();
		});

		test("a clone that waits for its slot is drawn as queued", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { status: "queued" }));

			expect(result.current.progress).toEqual({ type: "queue", data: {}, cancellable: false });
			unmount();
		});

		test("a clone that git has not reported on yet is drawn as started", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { cancellable: true }));

			expect(result.current.progress).toMatchObject({ type: "started", cancellable: true });
			expect(result.current.operationId).toBe("clone-docs");
			unmount();
		});

		test("an event of git is drawn as it came, with the percent counted from the first one received", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { seq: 1, cancellable: true, progress: receiving(20, 100) }));
			expect(result.current.progress).toMatchObject({ ...receiving(20, 100), cancellable: true });

			await update(cloneOf("docs", { seq: 2, cancellable: true, progress: receiving(60, 100) }));

			expect(result.current.progress.percentage).toBe(Math.round(((60 * 1.1 - 20) / (100 - 20)) * 100));
			unmount();
		});

		test("a clone the network dropped counts its percent again from the first one its retry received", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { seq: 1, cancellable: true, progress: receiving(20, 100) }));
			await update(
				cloneOf("docs", { seq: 2, cancellable: true, progress: { type: "waiting-server", data: {} } }),
			);
			expect(result.current.progress).toMatchObject({ type: "waiting-server" });

			await update(cloneOf("docs", { seq: 3, cancellable: true, progress: receiving(5, 100) }));
			await update(cloneOf("docs", { seq: 4, cancellable: true, progress: receiving(50, 100) }));

			expect(result.current.progress.percentage).toBe(Math.round(((50 * 1.1 - 5) / (100 - 5)) * 100));
			unmount();
		});

		test("a clone with no percent to show is told apart from one that only started", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { seq: 1, progress: { type: "download-no-progress", data: {} } }));

			expect(result.current.progress).toMatchObject({ type: "download-no-progress" });
			unmount();
		});

		test("the recovery of the catalog is drawn the way its clone is", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("docs", { id: "recover-docs", kind: "recover", seq: 1, progress: receiving(1, 4) }));

			expect(result.current.progress).toMatchObject({ type: "chunkedTransfer" });
			expect(result.current.operationId).toBe("recover-docs");
			unmount();
		});

		test("the clone of another catalog changes nothing", async () => {
			const { result, unmount } = await renderStarted();

			await update(cloneOf("api", { seq: 1, progress: receiving(1, 4) }));

			expect(result.current).toMatchObject({ isCloning: true, progress: null });
			unmount();
		});
	});

	describe("the end of the clone", () => {
		test("a finished clone refreshes the page and keeps `finish` for the card", async () => {
			const onDone = jest.fn();
			const { result } = await renderStarted({ onDone });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "done" }));

			expect(result.current).toMatchObject({
				isCloning: false,
				error: null,
				progress: { type: "finish", data: { isCancelled: false } },
			});
			expect(refreshPage).toHaveBeenCalledTimes(1);
			expect(onDone).toHaveBeenCalledTimes(1);
			expect(mockPushPath).not.toHaveBeenCalled();
			expect(setIsCancel).not.toHaveBeenCalled();
		});

		test("a finished clone opens the catalog when the card asks for a redirect", async () => {
			const { result } = await renderStarted({ redirectOnClone: "/docs" });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "done" }));

			expect(result.current.isCloning).toBe(false);
			expect(mockPushPath).toHaveBeenCalledWith("/docs");
			expect(refreshPage).not.toHaveBeenCalled();
		});

		test("redirects only once when navigation updates the router before the clone state settles", async () => {
			mockPushPath.mockImplementation((path: string) => {
				mockPath = path;
				mockLocation.dispatchEvent(new Event("change"));
			});
			await renderStarted({ redirectOnClone: "/docs" });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "done" }));

			expect(mockPushPath).toHaveBeenCalledTimes(1);
		});

		test("a cancelled clone refreshes the page instead of opening the catalog", async () => {
			const { result } = await renderStarted({ redirectOnClone: "/docs" });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "cancelled" }));

			expect(result.current.progress).toMatchObject({ type: "finish", data: { isCancelled: true } });
			expect(mockPushPath).not.toHaveBeenCalled();
			expect(refreshPage).toHaveBeenCalledTimes(1);
			expect(setIsCancel).not.toHaveBeenCalled();
		});

		test("a clone cancelled elsewhere hides a card that could not cancel it itself", async () => {
			await renderStarted({ cloneCancelDisabled: true });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "cancelled" }));

			expect(setIsCancel).toHaveBeenCalledWith(true);
		});

		test("a failed clone gives the card its error and neither refreshes nor redirects", async () => {
			const error = { message: "no network", props: { errorCode: "CloneError" } };
			const onDone = jest.fn();
			const { result } = await renderStarted({ redirectOnClone: "/docs", onDone });
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "error", error: error as never }));

			expect(result.current).toMatchObject({
				isCloning: false,
				error,
				progress: { type: "error", data: { error } },
			});
			expect(refreshPage).not.toHaveBeenCalled();
			expect(mockPushPath).not.toHaveBeenCalled();
			expect(onDone).not.toHaveBeenCalled();
		});

		test("a card that starts to watch after the clone ended still learns how it ended", async () => {
			const error = { message: "no network", props: { errorCode: "CloneError" } };
			const ends: [Partial<OperationState>, () => void][] = [
				[{ status: "done" }, () => expect(mockPushPath).toHaveBeenCalledWith("/docs")],
				[{ status: "cancelled" }, () => expect(refreshPage).toHaveBeenCalledTimes(1)],
				[{ status: "error", error: error as never }, () => expect(refreshPage).not.toHaveBeenCalled()],
			];

			for (const [end, check] of ends) {
				mockPushPath.mockClear();
				refreshPage.mockClear();
				const { result, unmount } = await renderStarted({ redirectOnClone: "/docs" });

				await receive({ type: "snapshot", operations: [cloneOf("docs", { seq: 4, ...end })] });

				expect(result.current.isCloning).toBe(false);
				check();
				unmount();
			}
		});

		test("the stream is left once the clone ended, and a new start watches from nothing", async () => {
			const { result, unmount } = await renderStarted();
			await update(cloneOf("docs", { seq: 1, status: "done" }));
			expect(connections[0].signal.aborted).toBe(true);

			act(() => result.current.start());
			await turn();

			expect(result.current).toMatchObject({ isCloning: true, progress: null, error: null });
			unmount();
		});
	});

	describe("the busy signal is held for the whole clone", () => {
		test("no hold before the clone starts", () => {
			const { unmount } = render();
			expect(cloneHolds()).toBe(0);
			unmount();
		});

		test("hold is taken for the duration of the clone", async () => {
			const { result, unmount } = await renderStarted();

			expect(result.current.isCloning).toBe(true);
			expect(cloneHolds()).toBe(1);

			unmount();
		});

		test("hold is released when the clone finishes", async () => {
			await renderStarted();
			await update(cloneOf("docs"));
			expect(cloneHolds()).toBe(1);

			await update(cloneOf("docs", { seq: 1, status: "done" }));

			expect(cloneHolds()).toBe(0);
		});

		test("hold is released when the clone fails", async () => {
			await renderStarted();
			await update(cloneOf("docs"));

			await update(cloneOf("docs", { seq: 1, status: "error", error: { message: "boom" } as never }));

			expect(cloneHolds()).toBe(0);
		});

		test("hold is released when the card unmounts mid-clone", async () => {
			const { unmount } = await renderStarted();
			expect(cloneHolds()).toBe(1);

			unmount();

			expect(cloneHolds()).toBe(0);
		});

		test("two cards cloning at once hold and release independently", async () => {
			const first = await renderStarted();
			const second = await renderStarted();
			expect(cloneHolds()).toBe(2);

			first.unmount();
			expect(cloneHolds()).toBe(1);

			second.unmount();
			expect(cloneHolds()).toBe(0);
		});
	});
});
