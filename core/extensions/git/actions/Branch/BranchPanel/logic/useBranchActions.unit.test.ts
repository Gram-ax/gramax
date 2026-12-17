/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";
import { useBranchActions } from "./useBranchActions";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getMergeData: () => "/merge-data" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));

jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { updateBranch: jest.fn() },
}));

jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: jest.fn() },
}));

const mockCheckoutBranch = jest.fn();
jest.mock("./useBranchCheckout", () => ({
	useBranchCheckout: () => ({ checkoutBranch: mockCheckoutBranch, checkoutDialog: null }),
}));

const mockGetMergeData = jest.fn();
jest.mock("@core-ui/hooks/useApi", () => ({
	useDeferApi: () => ({ call: mockGetMergeData }),
}));

jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

let mockIndex = new Map<string, string>();
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	__esModule: true,
	default: { getStatus: () => mockIndex },
}));

beforeEach(() => {
	mockIndex = new Map();
	jest.clearAllMocks();
	mockGetMergeData.mockResolvedValue({ ok: true });
	mockCheckoutBranch.mockResolvedValue({ ok: true, text: async () => "/catalog/article" });
});

const renderActions = () => renderHook(() => useBranchActions({ onCreated: jest.fn() }));

test("hands the conflict the catalog is left in to the confirm", async () => {
	const mergeData = {
		caller: MergeConflictCaller.Branch,
		conflictsPaths: ["article.md"],
		// Taken into the article: the merge editor owns none of it, and the repository is out of its
		// conflict state by the time the answer arrives.
		mergeFiles: [],
		ok: false,
	};
	mockGetMergeData.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce(mergeData);

	const { result } = renderActions();
	await act(() => result.current.switchBranch("feature"));

	expect(tryOpenMergeConflict).toHaveBeenCalledWith(expect.objectContaining({ mergeData }));
});

test("asks after the checkout, not before, so the answer describes the branch it arrived on", async () => {
	let currentBranch = "master";
	mockCheckoutBranch.mockImplementation(async (branchName: string) => {
		await Promise.resolve();
		currentBranch = branchName;
		return { ok: true, text: async () => "/catalog/article" };
	});
	mockGetMergeData.mockImplementation(async () => ({ ok: true, branch: currentBranch }));

	const { result } = renderActions();
	await act(() => result.current.switchBranch("feature"));

	expect(tryOpenMergeConflict).toHaveBeenCalledWith({ mergeData: { ok: true, branch: "feature" } });
});

test("says nothing more when the checkout itself did not go through", async () => {
	mockCheckoutBranch.mockResolvedValue(null);

	const { result } = renderActions();
	await act(() => result.current.switchBranch("feature"));

	expect(tryOpenMergeConflict).not.toHaveBeenCalled();
});

// The catalog in a conflict cannot be left for another branch: the frozen sides, the stash and the
// index all belong to the operation the reader is in the middle of.
test("refuses to switch while the catalog holds a conflict", async () => {
	mockIndex = new Map([["catalog/article.md", FileStatus.conflict]]);

	const { result } = renderActions();
	await act(() => result.current.switchBranch("feature"));

	expect(mockCheckoutBranch).not.toHaveBeenCalled();
	expect(toast).toHaveBeenCalled();
});

// Decided in the articles, a merge is still open until it is published: the index no longer calls any
// file conflicted, and the server refused the switch with an error the reader could not act on.
test("refuses to switch or branch off while a merge waits to be published", async () => {
	mockGetMergeData.mockResolvedValue({ deferred: true, mergeFiles: [], ok: false });

	const { result } = renderActions();
	await act(() => result.current.switchBranch("feature"));
	await act(() => result.current.createBranch("new-branch"));

	expect(mockCheckoutBranch).not.toHaveBeenCalled();
	expect(toast).toHaveBeenCalledTimes(2);
});

test("tracks switchingBranch while checkout is in flight and clears it on completion", async () => {
	let resolveCheckout: (value: { ok: boolean; text: () => Promise<string> }) => void;
	mockCheckoutBranch.mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveCheckout = resolve;
			}),
	);

	const { result } = renderActions();
	let pendingSwitch: Promise<void>;
	act(() => {
		pendingSwitch = result.current.switchBranch("feature");
	});

	await waitFor(() => expect(result.current.switchingBranch).toBe("feature"));
	expect(result.current.isCreating).toBe(false);
	expect(result.current.isProcessing).toBe(true);

	await act(async () => {
		resolveCheckout({ ok: true, text: async () => "/catalog/article" });
		await pendingSwitch;
	});

	expect(result.current.switchingBranch).toBeNull();
	expect(result.current.isProcessing).toBe(false);
});

test("ignores concurrent switchBranch calls while a switch is already in flight", async () => {
	let resolveCheckout: (value: { ok: boolean; text: () => Promise<string> }) => void;
	mockCheckoutBranch.mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveCheckout = resolve;
			}),
	);

	const { result } = renderActions();
	let firstSwitch: Promise<void>;
	act(() => {
		firstSwitch = result.current.switchBranch("feature-a");
	});

	await waitFor(() => expect(result.current.switchingBranch).toBe("feature-a"));

	await act(async () => {
		await result.current.switchBranch("feature-b");
	});

	expect(result.current.switchingBranch).toBe("feature-a");
	expect(mockCheckoutBranch).toHaveBeenCalledTimes(1);
	expect(mockCheckoutBranch).toHaveBeenCalledWith("feature-a");

	await act(async () => {
		resolveCheckout({ ok: true, text: async () => "/catalog/article" });
		await firstSwitch;
	});
});
