/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import FetchService from "@core-ui/ApiServices/FetchService";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useBranches } from "./useBranches";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getVersionControlResetBranchesUrl: () => "/branch/reset" };
	return { useApiUrlCreator: () => creator };
});
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn(async () => ({ ok: true, json: async () => [] })) },
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	const events = createEventEmitter();
	return { __esModule: true, default: { events } };
});

// A sync brought the merge of a scheduled request and the deletion of its branch, and the open panel kept
// listing the branch until another switch.
test("reads the branch list again after a sync", async () => {
	renderHook(() => useBranches());
	await waitFor(() => expect(FetchService.fetch).toHaveBeenCalledTimes(1));

	await act(() => SyncService.events.emit("finish", { syncData: {} } as never));

	expect(FetchService.fetch).toHaveBeenCalledTimes(2);
});
