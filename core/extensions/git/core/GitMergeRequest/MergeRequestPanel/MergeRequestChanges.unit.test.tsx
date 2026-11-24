/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getVersionControlDiffTreeUrl: jest.fn(() => "diff-tree-url"),
		getDraftMergeRequest: jest.fn(() => "draft-url"),
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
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
const mockOpenLive = jest.fn();
const mockOpenAtCommit = jest.fn();
jest.mock("@core-ui/hooks/diff/useSetArticleDiffView", () => ({
	__esModule: true,
	default: jest.fn((scope) => (scope ? mockOpenAtCommit : mockOpenLive)),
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
	ScrollShadowContainer: ({ children }: { children: unknown }) => children,
}));
const mockTree: { onOpen?: (entry: unknown) => void } = {};
jest.mock("./MergeRequestTree", () => ({
	MergeRequestTree: (props: { onOpen: (entry: unknown) => void }) => {
		mockTree.onOpen = props.onOpen;
		return null;
	},
}));

import FetchService from "@core-ui/ApiServices/FetchService";
import useSetArticleDiffView from "@core-ui/hooks/diff/useSetArticleDiffView";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import { render, waitFor } from "@testing-library/react";
import { MergeRequestChanges } from "./MergeRequestChanges";

const mockFetch = FetchService.fetch as jest.Mock;
const mockGetDiffTreeUrl = useApiUrlCreator().getVersionControlDiffTreeUrl as jest.Mock;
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
		delete mockTree.onOpen;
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

	it("opens an article of the live catalog against the merge base, keeping the catalog on its branch", async () => {
		render(<MergeRequestChanges onPathnamesChange={jest.fn()} targetRef="master" />);
		await waitFor(() => expect(mockTree.onOpen).toBeDefined());
		await waitFor(() => expect(mockUseSetArticleDiffView).toHaveBeenCalledWith(undefined, { commit: MERGE_BASE }));

		mockTree.onOpen({
			type: "item",
			pathname: `ges.example.com/team/repo/feature/repo:commit-${SOURCE_HEAD}/new`,
			livePathname: "team/repo/feature/-/new",
		});

		expect(mockOpenLive).toHaveBeenCalledWith(expect.objectContaining({ pathname: "team/repo/feature/-/new" }));
		expect(mockOpenAtCommit).not.toHaveBeenCalled();
	});

	it("opens an article the merge request deletes against the merge base, keeping the catalog on its branch", async () => {
		render(<MergeRequestChanges onPathnamesChange={jest.fn()} targetRef="master" />);
		await waitFor(() => expect(mockTree.onOpen).toBeDefined());
		const entry = {
			type: "item",
			pathname: `ges.example.com/team/repo/feature/repo:commit-${MERGE_BASE}/gone`,
			overview: { status: "delete" },
		};

		mockTree.onOpen(entry);

		expect(mockOpenLive).toHaveBeenCalledWith(entry);
		expect(mockOpenAtCommit).not.toHaveBeenCalled();
	});

	it("opens an article the live catalog does not have at the last commit of the source branch", async () => {
		render(<MergeRequestChanges onPathnamesChange={jest.fn()} targetRef="master" />);
		await waitFor(() => expect(mockTree.onOpen).toBeDefined());
		await waitFor(() =>
			expect(mockUseSetArticleDiffView).toHaveBeenCalledWith({ commit: SOURCE_HEAD }, { commit: MERGE_BASE }),
		);
		const entry = {
			type: "item",
			pathname: `ges.example.com/team/repo/feature/repo:commit-${SOURCE_HEAD}/gone`,
			overview: { status: "modified" },
		};

		mockTree.onOpen(entry);

		expect(mockOpenAtCommit).toHaveBeenCalledWith(entry);
		expect(mockOpenLive).not.toHaveBeenCalled();
	});
});
