import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, render } from "@testing-library/react";
import GlobalSyncCountService from "./GlobalSyncCount";
import SyncableWorkspacesService from "./SyncableWorkspaces";

const mockRequested: string[] = [];

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async (url: { toString(): string }) => {
		mockRequested.push(url.toString());
		return {
			ok: false,
			status: 403,
			json: async () => ({ message: "This action is not available on the documentation portal" }),
		};
	},
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const apiUrlCreator = {
		getAllSyncCountUrl: () => Url.fromBasePath("/api/storage/getAllSyncCount", ""),
		getAllSyncableWorkspacesUrl: () => Url.fromBasePath("/api/storage/getAllSyncableWorkspaces", ""),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: [{ sourceType: "GitLab" }] },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => {
	const workspace = { name: "docs", path: "/docs" };
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
		__esModule: true,
		default: { current: () => workspace, hasActive: () => true, workspaces: () => [workspace] },
	};
});
jest.mock("@core-ui/ContextServices/CatalogFetchTimers", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { canFetch: () => false, setTimer: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { events: { on: () => 0, off: () => undefined } },
}));

/**
 * A cloud upload flips the server into read-only mode for its duration, so a desktop sync poll that lands then is
 * refused as a documentation-portal action. Nobody asked for that poll, so nobody should see the refusal.
 */
describe("Desktop sync counters polled during a cloud upload", () => {
	beforeEach(() => {
		mockRequested.length = 0;
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test("the catalog sync counts show no dialog when refused", async () => {
		await act(async () => {
			render(
				<GlobalSyncCountService.Provider>
					<p>app</p>
				</GlobalSyncCountService.Provider>,
			);
		});

		expect(mockRequested).toEqual([expect.stringContaining("/api/storage/getAllSyncCount")]);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("the syncable workspaces show no dialog when refused", async () => {
		await act(async () => {
			render(
				<SyncableWorkspacesService.Init>
					<p>app</p>
				</SyncableWorkspacesService.Init>,
			);
		});

		expect(mockRequested).toEqual([expect.stringContaining("/api/storage/getAllSyncableWorkspaces")]);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});
});
