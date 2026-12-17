/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */

let mockExtendedMode = false;
const mockOpenPanel = jest.fn();

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
// The submit button follows a publish of the catalog through the operations registry, which needs page data.
jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	__esModule: true,
	default: () => ({ isRunning: false, progress: null }),
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => ({
	__esModule: true,
	default: { sync: jest.fn() },
}));
jest.mock("@ext/git/core/Diff/components/store/DiffExtendedModeStore", () => ({
	useDiffExtendedMode: () => mockExtendedMode,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/storage/components/useIsSourceDataValid", () => ({
	__esModule: true,
	default: () => true,
}));
jest.mock("@ui-kit/FloatingPanel", () => ({
	usePanelToggle: () => ({ open: mockOpenPanel }),
}));
jest.mock("@ui-kit/Textarea", () => ({
	AutogrowTextarea: ({ placeholder, value }: { placeholder: string; value: string }) =>
		require("react").createElement("textarea", { placeholder, value, readOnly: true }),
}));
jest.mock("./ConnectStorageButton", () => ({ ConnectStorageButton: () => null }));

import { useBranchCreationStore } from "@ext/git/actions/Branch/BranchPanel/logic/useBranchCreationStore";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { PublishFooter, type PublishFooterProps } from "./PublishFooter";

const props: PublishFooterProps = {
	message: "Update article",
	fileCount: 1,
	totalBytes: 1024,
	isPublishing: false,
	isInputDisabled: false,
	isPublishDisabled: false,
	isProtectedBranch: false,
	hasGitConflicts: false,
	onMessageChange: jest.fn(),
	onPublish: jest.fn(),
};

const view = () => (
	<TooltipProvider>
		<PublishFooter {...props} />
	</TooltipProvider>
);

describe("PublishFooter", () => {
	afterEach(() => {
		mockExtendedMode = false;
		mockOpenPanel.mockClear();
		useBranchCreationStore.setState({ isCreating: false });
	});

	it("hides the commit message outside advanced mode", () => {
		render(view());

		expect(screen.queryByPlaceholderText("commit-message...")).toBeNull();
		expect(screen.getByTestId("publish-main")).not.toBeNull();
	});

	it("shows the commit message in advanced mode", () => {
		mockExtendedMode = true;
		render(view());

		expect(screen.getByPlaceholderText("commit-message...")).not.toBeNull();
	});

	it("opens the branches panel and starts branch creation on a protected branch", () => {
		render(
			<TooltipProvider>
				<PublishFooter {...props} isProtectedBranch />
			</TooltipProvider>,
		);

		fireEvent.click(screen.getByText("add-new-branch"));

		expect(mockOpenPanel).toHaveBeenCalledTimes(1);
		expect(useBranchCreationStore.getState().isCreating).toBe(true);
	});
});
