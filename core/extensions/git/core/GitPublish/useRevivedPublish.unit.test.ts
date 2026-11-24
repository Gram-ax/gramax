/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationSettledListener, OperationState } from "@core/Operations/Operation";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import watchRevivedPublish from "@ext/git/core/GitPublish/logic/watchRevivedPublish";
import { renderHook } from "@testing-library/react";
import useRevivedPublish from "./useRevivedPublish";

const mockStore = { name: "store" };
const mockApiUrlCreator = { value: { name: "api-1" } };
const mockFetchSyncCounts = jest.fn();
const mockStop = jest.fn();

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const getCreator = () => {
		return mockApiUrlCreator.value;
	};
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/SyncCount/useSyncCount", () => ({
	useGlobalSyncCount: () => ({ fetchSyncCounts: mockFetchSyncCounts }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@core-ui/Operations/useOperation", () => ({ useOperationsStore: () => mockStore }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "docs:master" } }),
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { updateBranch: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { isPublishing: jest.fn(), settle: jest.fn() },
}));
jest.mock("@ext/git/core/GitPublish/logic/watchRevivedPublish", () => ({ __esModule: true, default: jest.fn() }));

const watch = watchRevivedPublish as jest.MockedFunction<typeof watchRevivedPublish>;
const settle = PublishEmitter.settle as jest.Mock;
const isPublishing = PublishEmitter.isPublishing as jest.Mock;
const updateBranch = BranchUpdaterService.updateBranch as jest.Mock;

const done = { id: "op-1", kind: "publish", status: "done" } as OperationState;

describe("useRevivedPublish", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockApiUrlCreator.value = { name: "api-1" };
		watch.mockReturnValue(mockStop);
	});

	it("watches the publish of the open catalog in the store of the window", () => {
		renderHook(() => useRevivedPublish());

		const [store, catalog] = watch.mock.calls[0];
		expect(watch).toHaveBeenCalledTimes(1);
		expect(store).toBe(mockStore);
		expect(catalog.subject).toBe(catalogSubject("/workspace", "docs"));
	});

	it("asks the publish of this window about the catalog by its name", () => {
		renderHook(() => useRevivedPublish());
		isPublishing.mockReturnValue(true);

		expect(watch.mock.calls[0][1].isPublishedHere()).toBe(true);
		expect(isPublishing).toHaveBeenCalledWith("docs");
	});

	it("ends a revived publish like a publish, then refreshes the branch and the sync counts", async () => {
		const order: string[] = [];
		settle.mockImplementation(async () => {
			order.push("settle");
		});
		updateBranch.mockImplementation(() => order.push("branch"));
		const { rerender } = renderHook(() => useRevivedPublish());
		mockApiUrlCreator.value = { name: "api-2" };
		rerender();

		const onSettled: OperationSettledListener = watch.mock.calls[0][2];
		await onSettled(done);

		expect(watch).toHaveBeenCalledTimes(1);
		expect(settle).toHaveBeenCalledWith({ name: "api-2" }, done);
		expect(updateBranch).toHaveBeenCalledWith({ name: "api-2" }, OnBranchUpdateCaller.Publish);
		expect(mockFetchSyncCounts).toHaveBeenCalledWith(false);
		expect(order).toEqual(["settle", "branch"]);
	});

	it("stops watching when it leaves", () => {
		const { unmount } = renderHook(() => useRevivedPublish());

		unmount();

		expect(mockStop).toHaveBeenCalledTimes(1);
	});
});
