import { MERGE_REQUEST_PANEL_ID } from "@ext/git/core/GitMergeRequest/constants";
import { MergeRequestPanel } from "@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestPanel";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { render } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";

let mockCatalogName = "my-catalog";
let mockMergeRequest: MergeRequest | null = null;

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: mockCatalogName } }),
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore", () => ({
	useMergeRequestStore: (selector: (state: { mergeRequest: MergeRequest | null; isDraft: boolean }) => unknown) =>
		selector({ mergeRequest: mockMergeRequest, isDraft: false }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ deleteMergeRequest: () => "/delete-mr" }),
}));
jest.mock("@core-ui/hooks/useApi", () => ({
	useApi: () => ({ call: jest.fn() }),
}));
jest.mock("@ext/errorHandlers/hooks/useIsOffline", () =>
	Object.defineProperty({ default: () => false }, "__esModule", { value: true }),
);
jest.mock("@ext/git/core/GitMergeRequest/components/MergeRequestTab", () =>
	Object.defineProperty({ default: () => null }, "__esModule", { value: true }),
);
jest.mock("@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestPanelMenu", () => ({
	MergeRequestPanelMenu: () => null,
}));
jest.mock("@ext/git/core/GitMergeRequest/MergeRequestPanel/useRestoreArticleViewOnPanelClose", () => ({
	useRestoreArticleViewOnPanelClose: () => {},
}));
jest.mock("@ui-kit/FloatingPanel", () => {
	const actual = jest.requireActual("@ui-kit/FloatingPanel");
	return {
		...actual,
		FloatingPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	};
});

const SAMPLE_MR = {
	title: "MR",
	sourceBranchRef: "feature",
	targetBranchRef: "master",
} as unknown as MergeRequest;

describe("MergeRequestPanel", () => {
	beforeEach(() => {
		localStorage.clear();
		useFloatingPanelStore.setState(useFloatingPanelStore.getInitialState(), true);
		useFloatingPanelStore.getState().registerPanel({ id: MERGE_REQUEST_PANEL_ID, title: "Merge request" });
		mockCatalogName = "my-catalog";
		mockMergeRequest = SAMPLE_MR;
		useFloatingPanelStore.getState().setIsOpen(MERGE_REQUEST_PANEL_ID, true);
	});

	it("stays open on a live catalog when a merge request exists", () => {
		render(<MergeRequestPanel />);
		expect(useFloatingPanelStore.getState().panels[MERGE_REQUEST_PANEL_ID]?.isOpen).toBe(true);
	});

	it("closes the panel when entering a catalog revision", () => {
		const { rerender } = render(<MergeRequestPanel />);
		expect(useFloatingPanelStore.getState().panels[MERGE_REQUEST_PANEL_ID]?.isOpen).toBe(true);

		mockCatalogName = "my-catalog:commit-fee525e1ced9f181e9cd0624d77511e7b81b01cc";
		rerender(<MergeRequestPanel />);

		expect(useFloatingPanelStore.getState().panels[MERGE_REQUEST_PANEL_ID]?.isOpen).toBe(false);
	});
});
