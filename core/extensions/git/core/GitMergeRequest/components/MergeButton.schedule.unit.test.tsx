/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import FetchService from "@core-ui/ApiServices/FetchService";
import { cancelScheduleFirst } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { mergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import MergeButton from "./MergeButton";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn(async () => ({ ok: true })) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const apiUrlCreator = { validateMerge: () => "validate", mergeRequestMerge: () => "merge" };
	return { useApiUrlCreator: () => apiUrlCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { user: { info: { mail: "m.ivanova@bank.ru" } } } },
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { updateBranch: jest.fn() },
}));
jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ui-kit/ConfirmPopover", () => ({
	ConfirmPopover: ({ onConfirm, children }: { onConfirm: () => void; children: ReactNode }) => (
		<>
			{children}
			<button onClick={onConfirm} type="button">
				confirm
			</button>
		</>
	),
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions", () => ({
	...jest.requireActual("@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions"),
	cancelScheduleFirst: jest.fn(),
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient", () => ({ useScheduleClient: () => "client" }));

const mergeRequest = {
	sourceBranchRef: "tarify-2027",
	targetBranchRef: "master",
	creator: { name: "М", email: "m.ivanova@bank.ru" },
	approvers: [],
} as unknown as MergeRequest;

const confirmMerge = async () => {
	render(<MergeButton hasConflicts={false} mergeRequest={mergeRequest} status="approved" />);
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "confirm" }));
	});
};

describe("MergeButton with a schedule", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mergeRequestStore.getState().reset();
		mergeRequestStore.setState({ mergeRequest, refresh: async () => {} });
	});

	it("is off with the reason while the branch has conflicts", async () => {
		render(
			<TooltipProvider>
				<MergeButton hasConflicts mergeRequest={mergeRequest} status="approved" />
			</TooltipProvider>,
		);
		const merge = screen.getByRole("button", { name: "git.merge.branches" });
		expect(merge.getAttribute("aria-disabled")).toBe("true");
		expect(screen.queryByRole("button", { name: "confirm" })).toBeNull();
		// A natively disabled button never showed its reason on hover; the kit's keeps it reachable.
		fireEvent.keyDown(document.body, { key: "Tab" });
		await act(async () => merge.focus());
		expect(screen.getAllByText("git.merge-requests.disable-button-reason.has-conflicts").length).toBeGreaterThan(0);
	});

	it("cancels the schedule of the branch before merging", async () => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(true);
		await confirmMerge();
		expect(cancelScheduleFirst).toHaveBeenCalledWith("client", mergeRequest);
		expect((FetchService.fetch as jest.Mock).mock.calls.map(([url]) => url)).toEqual(["validate", "merge"]);
	});

	it("does not merge when the schedule could not be cancelled", async () => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(false);
		await confirmMerge();
		expect((FetchService.fetch as jest.Mock).mock.calls.map(([url]) => url)).toEqual(["validate"]);
	});

	it("reads the plans again before merging, and does not merge into a plan that appeared meanwhile", async () => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(true);
		const refresh = jest.fn(async () => {
			mergeRequestStore.setState({
				planConflict: {
					plan: { sourceBranch: "zolotaya-karta", runAt: "2026-10-24T06:00:00.000Z", author: "p@bank.ru" },
					paths: ["catalog/tarify.md"],
				},
			});
		});
		mergeRequestStore.setState({ refresh });
		await confirmMerge();
		expect(refresh).toHaveBeenCalled();
		expect(cancelScheduleFirst).not.toHaveBeenCalled();
		expect((FetchService.fetch as jest.Mock).mock.calls.map(([url]) => url)).toEqual(["validate"]);
	});

	it.each([
		["the server published the request meanwhile", { schedule: { status: "done" } }],
		["the request is gone after the refresh", { mergeRequest: null }],
	])("does not merge when %s", async (_, after) => {
		(cancelScheduleFirst as jest.Mock).mockResolvedValue(true);
		mergeRequestStore.setState({ refresh: async () => mergeRequestStore.setState(after as never) });
		await confirmMerge();
		expect(cancelScheduleFirst).not.toHaveBeenCalled();
		expect((FetchService.fetch as jest.Mock).mock.calls.map(([url]) => url)).toEqual(["validate"]);
	});

	it("keeps the plan when the merge does not validate", async () => {
		(FetchService.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
		await confirmMerge();
		expect(cancelScheduleFirst).not.toHaveBeenCalled();
	});
});
