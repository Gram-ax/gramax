/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getDraftMergeRequest: () => "draft-url" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: false }),
}));
let mockCatalogName = "docs";
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: { name: string } }) => unknown) =>
		select({ data: { name: mockCatalogName } }),
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: {
		reset: jest.fn(),
		addListener: jest.fn(),
		removeListener: jest.fn(),
		updateBranch: jest.fn(),
	},
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => ({
	__esModule: true,
	default: { events: { on: jest.fn(), off: jest.fn() } },
}));

import FetchService from "@core-ui/ApiServices/FetchService";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { mergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useMergeRequestPanelState } from "./useMergeRequestPanelState";

const mockFetch = FetchService.fetch as jest.Mock;
const mockAddListener = BranchUpdaterService.addListener as jest.Mock;
const mockUpdateBranch = BranchUpdaterService.updateBranch as jest.Mock;

const mergeRequest = { sourceBranchRef: "feature", targetBranchRef: "master", approvers: [] };

describe("useMergeRequestPanelState", () => {
	beforeEach(() => {
		mockFetch.mockResolvedValue({ ok: false });
	});

	afterEach(() => {
		jest.clearAllMocks();
		mockCatalogName = "docs";
	});

	// A branch update tells every listener, and some of them reload what they show: opening a catalog must not do that.
	it("does not send a branch update to the other listeners when it mounts", () => {
		renderHook(() => useMergeRequestPanelState());

		expect(mockUpdateBranch).not.toHaveBeenCalled();
	});

	it("shows the merge request of the branch it gets", async () => {
		const { result } = renderHook(() => useMergeRequestPanelState());
		const onUpdateBranch = mockAddListener.mock.calls[0][0] as (branch: GitBranchData) => Promise<void>;

		await act(() => onUpdateBranch({ name: "feature", mergeRequest } as unknown as GitBranchData));

		await waitFor(() => expect(result.current.mergeRequest).toEqual(mergeRequest));
		expect(result.current.isDraft).toBe(false);
	});

	it("forgets the branch of the previous catalog: a refresh after the switch reloads nothing of it", async () => {
		const { rerender } = renderHook(() => useMergeRequestPanelState());
		const onUpdateBranch = mockAddListener.mock.calls[0][0] as (branch: GitBranchData) => Promise<void>;
		await act(() => onUpdateBranch({ name: "feature", mergeRequest } as unknown as GitBranchData));

		mockCatalogName = "other";
		rerender();
		mockFetch.mockClear();
		await act(() => mergeRequestStore.getState().refresh());

		expect(mockFetch).not.toHaveBeenCalled();
	});
});
