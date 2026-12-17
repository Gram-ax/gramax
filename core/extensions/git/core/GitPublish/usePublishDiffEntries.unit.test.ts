/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */
import type { DiffFlattenTreeAnyItem, DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, renderHook, waitFor } from "@testing-library/react";

const mockFetch = jest.fn();
let mockGitStatus = new Map<string, FileStatus>();
let mockPublishedChanges: DiffFlattenTreeAnyItem[] | undefined;

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	__esModule: true,
	default: { getStatus: () => mockGitStatus },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getVersionControlDiffTreeUrl: () => "/api/versionControl/diff/getDiffTree" };
	return { useApiUrlCreator: () => creator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: "docs" } }),
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/core/GitPublish/PublishChangesProvider", () => ({
	__esModule: true,
	default: {
		get value() {
			return mockPublishedChanges;
		},
		set value(next: DiffFlattenTreeAnyItem[] | undefined) {
			mockPublishedChanges = next;
		},
	},
}));

import usePublishDiffEntries from "./usePublishDiffEntries";

const makeTree = (name: string): DiffTree => ({
	overview: { modified: 1 },
	data: [
		{
			type: "item",
			name,
			filepath: { new: name, old: name },
			logicpath: name,
			overview: { added: 1, removed: 0, isLfs: false, size: 1, status: FileStatus.modified },
			isChanged: true,
			resources: [],
			hasChilds: false,
			indent: 0,
		},
	],
});

describe("usePublishDiffEntries PublishChangesProvider sync", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		mockGitStatus = new Map();
		mockPublishedChanges = undefined;
	});

	it("exposes diffTree.data only while open and matching current gitStatus, avoiding stale data on reopen", async () => {
		const tree1 = makeTree("a.md");
		const tree2 = makeTree("b.md");
		mockGitStatus = new Map([["a.md", FileStatus.modified]]);
		mockFetch.mockResolvedValueOnce({ ok: true, json: async () => tree1 });

		const { rerender, unmount } = renderHook(({ autoUpdate }) => usePublishDiffEntries({ autoUpdate }), {
			initialProps: { autoUpdate: true },
		});

		await waitFor(() => expect(mockPublishedChanges).toBe(tree1.data));

		// Closing the panel clears the published tree.
		rerender({ autoUpdate: false });
		expect(mockPublishedChanges).toBeUndefined();

		// A new edit arrives while closed; reopening must not flash the stale tree1 before tree2 resolves.
		let resolveSecond!: (res: unknown) => void;
		mockFetch.mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
		mockGitStatus = new Map([
			["a.md", FileStatus.modified],
			["b.md", FileStatus.new],
		]);
		rerender({ autoUpdate: true });
		expect(mockPublishedChanges).toBeUndefined();

		await act(async () => {
			resolveSecond({ ok: true, json: async () => tree2 });
		});
		expect(mockPublishedChanges).toBe(tree2.data);

		unmount();
		expect(mockPublishedChanges).toBeUndefined();
	});

	it("clears isEntriesLoading and cancels the 150ms loader timer when gitStatus empties mid-flight", async () => {
		jest.useFakeTimers();
		try {
			let resolveFirst!: (res: unknown) => void;
			mockFetch.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
			mockGitStatus = new Map([["a.md", FileStatus.modified]]);

			const { result, rerender } = renderHook(() => usePublishDiffEntries({ autoUpdate: true }));

			// Status empties before the 150ms timer fires.
			mockGitStatus = new Map();
			rerender();
			act(() => jest.advanceTimersByTime(200));
			expect(result.current.isEntriesLoading).toBe(false);

			await act(async () => {
				resolveFirst({ ok: true, json: async () => makeTree("a.md") });
			});
			expect(result.current.isEntriesLoading).toBe(false);
			expect(result.current.diffTree).toBeNull();

			// Status empties after the 150ms timer has already set isEntriesLoading to true.
			let resolveSecond!: (res: unknown) => void;
			mockFetch.mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
			mockGitStatus = new Map([["b.md", FileStatus.modified]]);
			rerender();
			act(() => jest.advanceTimersByTime(200));
			expect(result.current.isEntriesLoading).toBe(true);

			mockGitStatus = new Map();
			rerender();
			expect(result.current.isEntriesLoading).toBe(false);

			await act(async () => {
				resolveSecond({ ok: true, json: async () => makeTree("b.md") });
			});
			expect(result.current.isEntriesLoading).toBe(false);
			expect(result.current.diffTree).toBeNull();
		} finally {
			jest.useRealTimers();
		}
	});
});
