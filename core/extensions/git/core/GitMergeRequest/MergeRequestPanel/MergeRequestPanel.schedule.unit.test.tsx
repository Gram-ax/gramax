/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

import { cancelScheduleFirst } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { mergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MergeRequestPanel } from "./MergeRequestPanel";

const mockDeleteMergeRequest = jest.fn();

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({ useApiUrlCreator: () => ({}) }));
jest.mock("@core-ui/hooks/useApi", () => ({ useApi: () => ({ call: mockDeleteMergeRequest }) }));
jest.mock("@ext/errorHandlers/hooks/useIsOffline", () => ({ __esModule: true, default: () => false }));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ext/git/core/GitMergeRequest/components/MergeRequestTab", () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock("./useMergeRequestPanelAvailability", () => ({ useMergeRequestPanelAvailability: () => {} }));
jest.mock("./useRestoreArticleViewOnPanelClose", () => ({ useRestoreArticleViewOnPanelClose: () => {} }));
jest.mock("./MergeRequestPanelMenu", () => ({
	MergeRequestPanelMenu: ({ onDelete }: { onDelete: () => void }) => (
		<button onClick={onDelete} type="button">
			delete
		</button>
	),
}));
jest.mock("@ui-kit/FloatingPanel", () => ({
	FloatingPanel: ({ headerActions }: { headerActions: ReactNode }) => <>{headerActions}</>,
	PanelEmptyState: () => null,
	PanelEmptyStateDescription: () => null,
	PanelEmptyStateIcon: () => null,
	PanelEmptyStateTitle: () => null,
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions", () => ({ cancelScheduleFirst: jest.fn() }));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient", () => ({ useScheduleClient: () => "client" }));

const clickDelete = async () => {
	mergeRequestStore.setState({ mergeRequest: { sourceBranchRef: "tarify-2027" } as never });
	render(<MergeRequestPanel />);
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "delete" }));
	});
};

describe("deleting a request with a schedule", () => {
	beforeEach(() => jest.clearAllMocks());

	it("cancels the schedule of the branch first", async () => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(true);
		await clickDelete();
		expect(cancelScheduleFirst).toHaveBeenCalledWith(
			"client",
			expect.objectContaining({ sourceBranchRef: "tarify-2027" }),
		);
		expect(mockDeleteMergeRequest).toHaveBeenCalledTimes(1);
	});

	it("keeps the request when the schedule could not be cancelled", async () => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(false);
		await clickDelete();
		expect(mockDeleteMergeRequest).not.toHaveBeenCalled();
	});
});
