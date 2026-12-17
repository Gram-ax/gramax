/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, renderHook, waitFor } from "@testing-library/react";

const mockFetch = jest.fn();
let mockGitStatus = new Map<string, FileStatus>();
let mockExtendedMode = false;
let mockCatalogName: string | undefined = "docs";
let mockPublishChanges: DiffFlattenTreeAnyItem[] | undefined;

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetchInBackground: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	__esModule: true,
	default: { getStatus: () => mockGitStatus },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getVersionControlPublishChangesCountUrl: () => "/api/versionControl/diff/getPublishChangesCount",
	};
	return { useApiUrlCreator: () => creator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data?: { name?: string } }) => unknown) =>
		selector({ data: { name: mockCatalogName } }),
}));
jest.mock("@ext/git/core/Diff/components/store/DiffExtendedModeStore", () => ({
	useDiffExtendedMode: () => mockExtendedMode,
}));
jest.mock("@ext/git/core/GitPublish/PublishChangesProvider", () => ({
	__esModule: true,
	usePublishChanges: () => mockPublishChanges,
}));

import { resetPublishChangesCountStore, usePublishChangesCount } from "./usePublishChangesCount";

const treeEntries: DiffFlattenTreeAnyItem[] = [
	{ type: "node", indent: 0, logicpath: "docs", hasChilds: true, breadcrumbs: [] } as DiffFlattenTreeAnyItem,
	{ type: "item", indent: 1, filepath: { new: "docs/a.md", old: "docs/a.md" } } as DiffFlattenTreeAnyItem,
	{
		type: "resource",
		indent: 2,
		filepath: { new: "docs/pic.png", old: "docs/pic.png" },
		parentPath: { path: "docs/a.md", oldPath: "docs/a.md" },
	} as DiffFlattenTreeAnyItem,
	{
		type: "resource",
		indent: 0,
		filepath: { new: "docs/orphan.comments.yaml", old: "docs/orphan.comments.yaml" },
	} as DiffFlattenTreeAnyItem,
];

describe("usePublishChangesCount", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		mockGitStatus = new Map();
		mockExtendedMode = false;
		mockCatalogName = "docs";
		mockPublishChanges = undefined;
		resetPublishChangesCountStore();
	});

	it("returns 0 without fetching when git status is empty or on a revision", () => {
		const empty = renderHook(() => usePublishChangesCount({ isPanelOpen: false, isRevision: false }));
		expect(empty.result.current).toBe(0);
		expect(mockFetch).not.toHaveBeenCalled();

		mockGitStatus = new Map([["docs/a.md", FileStatus.modified]]);
		const revision = renderHook(() => usePublishChangesCount({ isPanelOpen: false, isRevision: true }));
		expect(revision.result.current).toBe(0);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("fetches counts once for non-empty status, shares across instances, and switches modes without refetching", async () => {
		mockGitStatus = new Map([
			["docs/a.md", FileStatus.modified],
			["docs/pic.png", FileStatus.new],
		]);
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => ({ simple: 1, extended: 2 }),
		});

		const first = renderHook(() => usePublishChangesCount({ isPanelOpen: false, isRevision: false }));
		const second = renderHook(() => usePublishChangesCount({ isPanelOpen: false, isRevision: false }));

		await waitFor(() => expect(first.result.current).toBe(1));
		expect(second.result.current).toBe(1);
		expect(mockFetch).toHaveBeenCalledTimes(1);

		mockExtendedMode = true;
		first.rerender();
		expect(first.result.current).toBe(2);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("syncs directly with diffTree while the publish panel is open and keeps that count on close", () => {
		mockGitStatus = new Map([
			["docs/a.md", FileStatus.modified],
			["docs/pic.png", FileStatus.new],
			["docs/orphan.comments.yaml", FileStatus.delete],
		]);
		mockPublishChanges = treeEntries;

		const { result, rerender } = renderHook(
			({ isPanelOpen }) => usePublishChangesCount({ isPanelOpen, isRevision: false }),
			{ initialProps: { isPanelOpen: true } },
		);

		expect(result.current).toBe(2);
		expect(mockFetch).not.toHaveBeenCalled();

		mockExtendedMode = true;
		rerender({ isPanelOpen: true });
		expect(result.current).toBe(3);

		mockPublishChanges = undefined;
		rerender({ isPanelOpen: false });
		expect(result.current).toBe(3);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("fetches on close if git status changed while the panel was open and diffTree had not settled", async () => {
		const initialStatus = new Map([["docs/a.md", FileStatus.modified]]);
		mockGitStatus = initialStatus;
		mockPublishChanges = treeEntries;
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => ({ simple: 5, extended: 7 }),
		});

		const { result, rerender } = renderHook(
			({ isPanelOpen }) => usePublishChangesCount({ isPanelOpen, isRevision: false }),
			{ initialProps: { isPanelOpen: true } },
		);
		expect(result.current).toBe(2);

		// A save happens while the panel is open; diffTree has not yet refreshed before the user closes the panel.
		mockGitStatus = new Map([
			["docs/a.md", FileStatus.modified],
			["docs/b.md", FileStatus.new],
		]);
		rerender({ isPanelOpen: true });

		mockPublishChanges = undefined;
		rerender({ isPanelOpen: false });

		await waitFor(() => expect(result.current).toBe(5));
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("drops stale responses when catalog changes and resets to 0 when changes clear", async () => {
		let resolveOld!: (value: unknown) => void;
		mockFetch.mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)));
		mockGitStatus = new Map([["old/a.md", FileStatus.modified]]);
		mockCatalogName = "old";

		const { result, rerender } = renderHook(() =>
			usePublishChangesCount({ isPanelOpen: false, isRevision: false }),
		);

		mockCatalogName = "next";
		mockGitStatus = new Map();
		rerender();
		expect(result.current).toBe(0);

		await act(async () => {
			resolveOld({ ok: true, json: async () => ({ simple: 9, extended: 9 }) });
		});
		expect(result.current).toBe(0);
	});
});
