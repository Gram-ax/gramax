import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { RequestStatus } from "@core-ui/hooks/useApi";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import usePublishHealth from "./usePublishHealth";

const answer = (code: string) => ({ ok: true, status: 200, json: async () => ({ code }) });
const mockFetcher = jest.fn(async () => answer("ok"));

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (name: string) => (name === "Fetcher" ? mockFetcher : undefined),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const apiUrlCreator = {
		getStoragePublishHealthcheckUrl: () =>
			require("@core-ui/ApiServices/Types/Url").default.from({ pathname: "/api/storage/publishHealthcheck" }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const syncEnded = (ok: boolean) => ({ syncData: { mergeData: { ok } } as never });
const setPanelOpen = (isOpen: boolean) => act(() => useFloatingPanelStore.getState().setIsOpen("publish", isOpen));

describe("publish healthcheck", () => {
	beforeEach(() => {
		mockFetcher.mockReset();
		mockFetcher.mockImplementation(async () => answer("ok"));
		useFloatingPanelStore.getState().registerPanel({ id: "publish", title: "Publish" });
		useFloatingPanelStore.getState().setIsOpen("publish", true);
	});
	afterEach(() => useFloatingPanelStore.getState().unregisterPanel("publish"));

	it("asks the server once when the publish panel opens", async () => {
		renderHook(() => usePublishHealth(true));

		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));
	});

	it("coalesces changes during a running check and resolves recheck with the latest answer", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
		let settleFirst: (value: ReturnType<typeof answer>) => void = () => {};
		let settleLast: (value: ReturnType<typeof answer>) => void = () => {};
		mockFetcher
			.mockImplementationOnce(() => new Promise((resolve) => (settleFirst = resolve)))
			.mockImplementationOnce(() => new Promise((resolve) => (settleLast = resolve)));
		try {
			const { result } = renderHook(() => usePublishHealth(true));
			await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));
			let settled = false;
			let rechecked: ReturnType<typeof result.current.recheck>;
			act(() => {
				rechecked = result.current.recheck();
				void result.current.waitForCurrentCheck().then(() => (settled = true));
				GitIndexService.events.emitSync("index-changed", { catalogName: "docs", changed: 1 });
				void SyncService.events.emit("conflict-resolved", {});
				void SyncService.events.emit("conflict-aborted", {});
			});
			expect(mockFetcher).toHaveBeenCalledTimes(1);
			await act(async () => settleFirst(answer("has-git-conflicts")));
			await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(2));
			expect(result.current.status).toBe(RequestStatus.Loading);
			expect(settled).toBe(false);
			await act(async () => settleLast(answer("ok")));
			await waitFor(() => expect(settled).toBe(true));
			await expect(rechecked!).resolves.toEqual({ code: "ok" });
			expect(result.current.hasGitConflicts).toBe(false);
			expect(mockFetcher).toHaveBeenCalledTimes(2);
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it("waits even before the queued request has rendered and releases publish on cancellation", async () => {
		await setPanelOpen(false);
		let respond: (value: ReturnType<typeof answer>) => void;
		mockFetcher.mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)));
		const { result } = renderHook(() => usePublishHealth(true));
		await expect(result.current.waitForCurrentCheck()).resolves.toBe(true);
		expect(mockFetcher).not.toHaveBeenCalled();

		let published = false;
		let completion: Promise<void>;
		act(() => {
			void result.current.recheck();
			completion = result.current.waitForCurrentCheck().then(() => {
				published = true;
			});
		});
		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));
		expect(published).toBe(false);
		await act(async () => respond({ ...answer(""), status: 499 }));
		await completion!;
		expect(published).toBe(true);
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	it("settles a running recheck without starting queued work after unmount", async () => {
		let settle: (value: ReturnType<typeof answer>) => void = () => {};
		mockFetcher.mockImplementationOnce(() => new Promise((resolve) => (settle = resolve)));
		const { result, unmount } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));
		let rechecked: ReturnType<typeof result.current.recheck>;
		act(() => {
			rechecked = result.current.recheck();
		});
		const waitingToPublish = result.current.waitForCurrentCheck();
		unmount();
		settle(answer("ok"));
		await expect(waitingToPublish).resolves.toBe(false);

		await expect(rechecked!).resolves.toEqual({ code: "ok" });
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	it("settles a captured recheck called after unmount without issuing a request", async () => {
		const { result, unmount } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.healthcheckPending).toBe(false));
		const recheck = result.current.recheck;
		unmount();
		let settled = false;
		const completion = Promise.resolve(recheck()).then((answer) => {
			settled = true;
			return answer;
		});
		await Promise.resolve();

		expect(settled).toBe(true);
		await expect(completion).resolves.toBeUndefined();
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	it("does not start a scheduled check after immediate unmount", async () => {
		const { unmount } = renderHook(() => usePublishHealth(true));
		unmount();
		await act(async () => {
			await Promise.resolve();
		});

		expect(mockFetcher).not.toHaveBeenCalled();
	});

	it("drops the resolve button once a conflict is resolved in the merge window", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));

		await act(() => SyncService.events.emit("conflict-resolved", {}));

		await waitFor(() => expect(result.current.hasGitConflicts).toBe(false));
		expect(mockFetcher).toHaveBeenCalledTimes(2);
	});

	// A conflict decided in the article, in its properties or in a file beside it never reaches
	// SyncService: every one of them ends in a fresh index read, and that is what the footer follows.
	it("drops the resolve button when the index says the conflict is gone", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));

		await act(() => GitIndexService.events.emitSync("index-changed", { catalogName: "docs", changed: 1 }));

		await waitFor(() => expect(result.current.hasGitConflicts).toBe(false));
	});

	it("drops the resolve button when a sync ends clean and the conflict is gone", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));

		await act(() => SyncService.events.emit("finish", syncEnded(true)));

		await waitFor(() => expect(result.current.hasGitConflicts).toBe(false));
	});

	it("keeps the resolve button while a sync that ran into the conflict is in the merge window", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));

		// Mid-merge the server would answer "ok" — asking now is what flips the footer wrongly.
		await act(() => SyncService.events.emit("finish", syncEnded(false)));

		expect(mockFetcher).toHaveBeenCalledTimes(1);
		expect(result.current.hasGitConflicts).toBe(true);
	});

	it("shows the resolve button when a sync meets a conflict and the merge is aborted", async () => {
		// «Опубликовать» on screen, the sync before publishing runs into a conflict, the user aborts the
		// merge: the repo is back with the conflict, and only asking again shows it.
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.healthcheckPending).toBe(false));
		expect(result.current.hasGitConflicts).toBe(false);
		await act(() => SyncService.events.emit("finish", syncEnded(false)));
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));

		await act(() => SyncService.events.emit("conflict-aborted", {}));

		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));
	});

	it("a sync ending with no conflict on screen does not ask again", async () => {
		renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));

		await act(() => SyncService.events.emit("finish", syncEnded(true)));

		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	it("keeps the last answer on screen while it asks again", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("has-git-conflicts"));
		const { result } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(true));
		let settle: (v: ReturnType<typeof answer>) => void = () => {};
		mockFetcher.mockImplementationOnce(() => new Promise((resolve) => (settle = resolve)));

		await act(async () => void SyncService.events.emit("conflict-resolved", {}));

		expect(result.current.healthcheckPending).toBe(false);
		expect(result.current.hasGitConflicts).toBe(true);
		await act(async () => settle(answer("ok")));
		await waitFor(() => expect(result.current.hasGitConflicts).toBe(false));
	});

	it("asks again every time the panel opens, not only the first", async () => {
		renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));

		await setPanelOpen(false);
		expect(mockFetcher).toHaveBeenCalledTimes(1);
		await setPanelOpen(true);

		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(2));
	});

	it("stops listening when the panel content unmounts", async () => {
		const { unmount } = renderHook(() => usePublishHealth(true));
		await waitFor(() => expect(mockFetcher).toHaveBeenCalledTimes(1));

		unmount();
		await act(() => SyncService.events.emit("conflict-resolved", {}));

		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});
});
