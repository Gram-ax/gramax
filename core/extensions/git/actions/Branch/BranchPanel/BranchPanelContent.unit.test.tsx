/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import FetchService from "@core-ui/ApiServices/FetchService";
import { render, waitFor } from "@testing-library/react";
import { BranchPanelContent } from "./BranchPanelContent";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getVersionControlResetBranchesUrl: () => "/branch/reset" };
	return { useApiUrlCreator: () => creator };
});
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/useCurrentBranch", () => ({
	useCurrentBranch: () => ({ branch: { name: "master" } }),
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn(async () => ({ ok: true, json: async () => [] })) },
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn(), updateBranch: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ui-kit/FloatingPanel", () => ({ PanelLoader: () => null }));
jest.mock("./components/BranchList", () => ({ BranchList: () => null }));
jest.mock("./components/BranchSearch", () => ({ BranchSearch: () => null }));
jest.mock("./components/CreateBranchForm", () => ({ CreateBranchForm: () => null }));

const mockActions: { callbacks?: Record<string, () => unknown> } = {};
jest.mock("./logic/useBranchActions", () => ({
	useBranchActions: (callbacks: Record<string, () => unknown>) => {
		mockActions.callbacks = callbacks;
		return { switchBranch: jest.fn(), createBranch: jest.fn(), isProcessing: false, checkoutDialog: null };
	},
}));

// Reading the list fetches every branch from the remote and every merge request; the checkout has
// already pulled the branch, and nothing in the list changes with it. Kept the list behind a loader
// for seconds after each switch.
test("does not read the branch list again after a switch", async () => {
	render(<BranchPanelContent allowActions allowCreate isCreating={false} setIsCreating={jest.fn()} />);
	await waitFor(() => expect(FetchService.fetch).toHaveBeenCalledTimes(1));

	await mockActions.callbacks?.onSwitched?.();

	expect(FetchService.fetch).toHaveBeenCalledTimes(1);
});
