/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@core-ui/ContextServices/ApiUrlCreator", () => ({
	__esModule: true,
	default: {
		value: {
			getVersionControlDiffTreeUrl: jest.fn(() => "diff-tree-url"),
			getDraftMergeRequest: jest.fn(() => "draft-url"),
		},
	},
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	__esModule: true,
	default: { getStatus: () => null },
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { branch: null, addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/core/Diff/components/Changes/DiffEntries", () => ({
	DiffEntriesLoadStage: { NotLoaded: 0, Loading: 1, Ready: 2 },
}));
jest.mock("@core-ui/hooks/diff/useSetArticleDiffView", () => ({
	__esModule: true,
	default: jest.fn(() => jest.fn()),
}));
jest.mock("@ext/git/core/Diff/components/store/DiffExtendedModeStore", () => ({
	useDiffExtendedMode: () => false,
}));
jest.mock("@ext/git/core/GitPublish/PublishPanel/components/PublishChangeCount", () => ({
	PublishChangeCount: () => null,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/FloatingPanel", () => ({
	PanelLoader: () => null,
}));
jest.mock("@ui-kit/ScrollShadowContainer", () => ({
	ScrollShadowContainer: () => null,
}));
jest.mock("./MergeRequestTree", () => ({
	MergeRequestTree: () => null,
}));

import FetchService from "@core-ui/ApiServices/FetchService";
import ApiUrlCreatorService from "@core-ui/ContextServices/ApiUrlCreator";
import useSetArticleDiffView from "@core-ui/hooks/diff/useSetArticleDiffView";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import { render, waitFor } from "@testing-library/react";
import { MergeRequestChanges } from "./MergeRequestChanges";

const mockFetch = FetchService.fetch as jest.Mock;
const mockGetDiffTreeUrl = ApiUrlCreatorService.value.getVersionControlDiffTreeUrl as jest.Mock;
const mockUseSetArticleDiffView = useSetArticleDiffView as jest.Mock;
const branchUpdater = BranchUpdaterService as unknown as { branch: unknown };

const SOURCE_HEAD = "a".repeat(40);
const MERGE_BASE = "b".repeat(40);

describe("MergeRequestChanges", () => {
	beforeEach(() => {
		branchUpdater.branch = {
			name: "feature",
			lastCommitOid: SOURCE_HEAD,
			mergeRequest: { targetBranchRef: "master", sourceBranchRef: "feature" },
		};
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve({ data: [], overview: {}, mergeBase: MERGE_BASE }),
		});
	});

	afterEach(() => {
		jest.clearAllMocks();
	});

	it("lists the changes between the merge base and the last commit of the source branch", async () => {
		render(<MergeRequestChanges onPathnamesChange={jest.fn()} targetRef="master" />);

		await waitFor(() => expect(mockGetDiffTreeUrl).toHaveBeenCalled());
		expect(mockGetDiffTreeUrl).toHaveBeenLastCalledWith({ reference: "master" }, { commit: SOURCE_HEAD });
	});

	it("reports the live pathnames of the source branch articles, as the comments are keyed", async () => {
		mockFetch.mockResolvedValue({
			ok: true,
			json: () =>
				Promise.resolve({
					data: [
						{
							type: "item",
							pathname: `ges.example.com/team/repo/feature/repo:commit-${SOURCE_HEAD}/new`,
							livePathname: "team/repo/feature/-/new",
						},
					],
					overview: {},
					mergeBase: MERGE_BASE,
				}),
		});
		const onPathnamesChange = jest.fn();

		render(<MergeRequestChanges onPathnamesChange={onPathnamesChange} targetRef="master" />);

		await waitFor(() => expect(onPathnamesChange).toHaveBeenLastCalledWith(["team/repo/feature/-/new"]));
	});

	it("keeps the pathname of an article that is not in the live catalog", async () => {
		const pathname = `ges.example.com/team/repo/feature/repo:commit-${SOURCE_HEAD}/gone`;
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve({ data: [{ type: "item", pathname }], overview: {}, mergeBase: MERGE_BASE }),
		});
		const onPathnamesChange = jest.fn();

		render(<MergeRequestChanges onPathnamesChange={onPathnamesChange} targetRef="master" />);

		await waitFor(() => expect(onPathnamesChange).toHaveBeenLastCalledWith([pathname]));
	});

	it("opens a changed article between the merge base and the last commit of the source branch", async () => {
		render(<MergeRequestChanges onPathnamesChange={jest.fn()} targetRef="master" />);

		await waitFor(() =>
			expect(mockUseSetArticleDiffView).toHaveBeenLastCalledWith({ commit: SOURCE_HEAD }, { commit: MERGE_BASE }),
		);
	});
});
