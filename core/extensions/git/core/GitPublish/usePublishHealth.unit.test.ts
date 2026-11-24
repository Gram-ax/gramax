import GitIndexService from "@core-ui/ContextServices/GitIndexService";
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
