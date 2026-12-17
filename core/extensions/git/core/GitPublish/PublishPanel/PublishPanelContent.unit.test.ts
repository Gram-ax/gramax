/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */

let mockIsPanelOpen = true;
let mockExtendedMode = false;
const mockSelectAllRow = jest.fn();
let mockHealth: { status: string; data?: unknown } = { status: "ready" };
const mockCheckHealth = jest.fn();
const mockBeforeArticleCheck = jest.fn();
let mockArticleCheck: { state: string; problems: Map<string, unknown[]>; waitResult?: Map<string, unknown[]> } = {
	state: "done",
	problems: new Map(),
};
const mockSetIsOpen = jest.fn();

jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: jest.fn(() => new Promise(() => undefined)) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
let mockShownView: { isDefault: boolean; component: unknown } = { isDefault: true, component: null };
const mockSetDefaultView = jest.fn();
const mockSetView = jest.fn();
const mockSetArticleDiffView = jest.fn();
const mockUsePublishSelectionArgs = jest.fn();
const mockPublishTreeConflictPaths = jest.fn();
let mockSelectedFiles = new Set(["article.md"]);
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: {
		isDefaultView: () => mockShownView.isDefault,
		get currentView() {
			return mockShownView.component;
		},
		setDefaultView: mockSetDefaultView,
		setView: mockSetView,
	},
}));
jest.mock("@core-ui/hooks/diff/useSetArticleDiffView", () => ({
	__esModule: true,
	default: () => mockSetArticleDiffView,
}));
jest.mock("@core-ui/hooks/useApi", () => ({
	RequestStatus: { Init: "init", Loading: "loading", Ready: "ready", Error: "error" },
	useApi: () => ({ data: mockHealth.data, status: mockHealth.status, call: mockCheckHealth }),
	useDeferApi: () => jest.fn(async () => ({})),
}));
jest.mock("@ext/git/core/GitPublish/articleCheck/usePublishArticleCheck", () => ({
	__esModule: true,
	default: () => ({
		state: mockArticleCheck.state,
		problems: mockArticleCheck.problems,
		checkNow: async () => {
			await mockBeforeArticleCheck();
			return mockArticleCheck.waitResult ?? mockArticleCheck.problems;
		},
	}),
}));
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({ useItemLinks: () => [] }));
jest.mock("@ext/healthcheck/components/HealthcheckTrigger", () => ({ openHealthcheckModal: jest.fn() }));
jest.mock("./components/PublishCheckStatus", () => ({
	articlesLabel: (count: number) => String(count),
	PublishCheckStatus: () => null,
}));
jest.mock("@ext/storage/components/useIsSourceDataValid", () => ({
	__esModule: true,
	default: () => true,
}));
jest.mock("@core-ui/stores/ScrollPositionStore", () => ({
	useScrollPositionStore: (selector: (state: { clearAll: () => void }) => unknown) =>
		selector({ clearAll: jest.fn() }),
}));
jest.mock("@ext/git/core/Diff/components/store/DiffExtendedModeStore", () => ({
	useDiffExtendedMode: () => mockExtendedMode,
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useDiffToggle", () => ({
	useDiffSwitch: () => ({ enable: jest.fn(), disable: jest.fn(), isOn: false, isCurrentArticle: () => false }),
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useLeaveDiffView", () => ({
	useLeaveDiffView: () => jest.fn(),
}));
jest.mock("@ext/git/core/GitPublish/useDiscard", () => ({
	useDiscard: () => ({ discard: jest.fn() }),
}));
jest.mock("./useLeaveDeletedArticle", () => ({
	useLeaveDeletedArticle: () => ({ leave: () => false, noteDiscard: () => {} }),
}));
jest.mock("@ext/git/core/GitPublish/usePublish", () => ({
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/git/core/GitPublish/usePublishDiffEntries", () => ({
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/git/core/GitPublish/usePublishSelectedFiles", () => ({
	__esModule: true,
	default: (props: unknown) => {
		mockUsePublishSelectionArgs(props);
		return {
			selectedFiles: mockSelectedFiles,
			isSelectedAll: true,
			selectFile: jest.fn(),
			selectAll: jest.fn(),
			isSelected: () => true,
			resetSelection: jest.fn(),
		};
	},
}));
jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/FloatingPanel", () => {
	const { createElement } = require("react");
	return {
		PanelEmptyState: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
		PanelEmptyStateDescription: ({ children }: { children: React.ReactNode }) => createElement("p", null, children),
		PanelEmptyStateIcon: () => null,
		PanelEmptyStateTitle: ({ children }: { children: React.ReactNode }) => createElement("h2", null, children),
		useFloatingPanelStore: (
			selector: (state: { panels: { publish: { isOpen: boolean } }; setIsOpen: () => void }) => unknown,
		) => selector({ panels: { publish: { isOpen: mockIsPanelOpen } }, setIsOpen: mockSetIsOpen }),
	};
});
jest.mock("@ui-kit/Loader", () => ({ Loader: () => null }));
jest.mock("@ui-kit/ScrollShadowContainer", () => ({
	ScrollShadowContainer: ({ children }: { children: React.ReactNode }) =>
		require("react").createElement("div", null, children),
}));
jest.mock("./components/PublishFooter", () => ({
	PublishFooter: ({
		onPublish,
		isProtectedBranch,
		hasGitConflicts,
		isPublishDisabled,
		publishDisabledReason,
		isPublishing,
	}: {
		onPublish: () => void;
		isProtectedBranch: boolean;
		hasGitConflicts: boolean;
		isPublishDisabled: boolean;
		publishDisabledReason?: string;
		isPublishing: boolean;
	}) =>
		require("react").createElement("button", {
			"data-testid": "publish-footer",
			"data-disabled": String(isPublishDisabled),
			"data-reason": publishDisabledReason ?? "",
			"data-protected-branch": String(isProtectedBranch),
			"data-git-conflicts": String(hasGitConflicts),
			"data-is-publishing": String(isPublishing),
			onClick: onPublish,
		}),
}));
jest.mock("./components/PublishSelectAllRow", () => ({
	PublishSelectAllRow: (props: unknown) => {
		mockSelectAllRow(props);
		return null;
	},
}));
jest.mock("./components/RunningPublishStatus", () => ({
	RunningPublishStatus: () => require("react").createElement("div", { "data-testid": "running-publish" }),
}));
jest.mock("./components/PublishTree", () => ({
	PublishTree: ({
		entries,
		canDiscard,
		conflictPaths,
		onOpen,
	}: {
		entries: Array<{ name?: string }>;
		canDiscard: boolean;
		conflictPaths?: ReadonlySet<string>;
		onOpen: (entry: unknown) => void;
	}) => {
		mockPublishTreeConflictPaths(conflictPaths);
		return require("react").createElement(
			"div",
			{ "data-testid": "publish-tree", "data-can-discard": String(canDiscard) },
			entries.map((entry) =>
				require("react").createElement("span", { key: entry.name, onClick: () => onOpen(entry) }, entry.name),
			),
		);
	},
}));

import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import usePublish from "@ext/git/core/GitPublish/usePublish";
import usePublishDiffEntries from "@ext/git/core/GitPublish/usePublishDiffEntries";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { PUBLISH_COMPLETED_HOLD_MS } from "./components/usePublishActionState";
import { PublishPanelContent } from "./PublishPanelContent";

const diffTree: DiffTree = {
	overview: { added: 0, deleted: 0, modified: 1 },
	data: [
		{
			type: "item",
			name: "article.md",
			pathname: "article.md",
			logicpath: "article.md",
			filepath: { new: "article.md", old: "article.md" },
			overview: { added: 0, removed: 0, isLfs: false, size: 1, status: FileStatus.modified },
			isChanged: true,
			resources: [],
			hasChilds: false,
			indent: 0,
		},
	],
};

const mockUsePublish = usePublish as jest.MockedFunction<typeof usePublish>;
const mockUsePublishDiffEntries = usePublishDiffEntries as jest.MockedFunction<typeof usePublishDiffEntries>;

describe("PublishPanelContent", () => {
	beforeEach(() => {
		mockIsPanelOpen = true;
		mockExtendedMode = false;
		mockUsePublish.mockReturnValue({
			isPublishing: false,
			message: "Update article",
			publish: jest.fn(),
			setMessage: jest.fn(),
		});
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});
	});

	afterEach(() => {
		mockHealth = { status: "ready" };
		mockShownView = { isDefault: true, component: null };
		mockSelectedFiles = new Set(["article.md"]);
		jest.clearAllMocks();
	});

	// The conflict can be the only thing left: its article renders byte-identical to the repository, or
	// its one entry is a resource the tree hides. Publication is blocked all the same, and a green
	// "everything is published" is then the only thing the reader is told.
	it("names the conflicts instead of claiming everything is published", () => {
		mockHealth = {
			status: "ready",
			data: {
				code: "has-unresolved-article-conflicts",
				conflicts: [{ count: 1, path: "article.md" }],
			},
		};
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: { data: [], overview: { added: 0, deleted: 0, modified: 0 } } as never,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		render(createElement(PublishPanelContent));

		expect(screen.queryByText("git.publish.empty-state.title")).toBeNull();
	});

	it("keeps the previous changes visible while publishing after the current diff becomes empty", () => {
		const view = render(createElement(PublishPanelContent));

		expect(screen.getByText("article.md")).not.toBeNull();

		mockUsePublish.mockReturnValue({
			isPublishing: true,
			message: "Update article",
			publish: jest.fn(),
			setMessage: jest.fn(),
		});
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: null,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		view.rerender(createElement(PublishPanelContent));

		expect(screen.getByText("article.md")).not.toBeNull();
		expect(screen.queryByText("git.publish.empty-state.title")).toBeNull();
	});

	it("captures the changes before the publishing state is rendered", async () => {
		const publish = jest.fn(() => new Promise<boolean>(() => undefined));
		mockUsePublish.mockReturnValue({
			isPublishing: false,
			message: "Update article",
			publish,
			setMessage: jest.fn(),
		});
		const view = render(createElement(PublishPanelContent));

		// the click awaits the pre-publish healthcheck before publish() runs
		await act(async () => {
			fireEvent.click(screen.getByTestId("publish-footer"));
		});
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: null,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});
		view.rerender(createElement(PublishPanelContent));

		expect(publish).toHaveBeenCalledTimes(1);
		expect(screen.getByText("article.md")).not.toBeNull();
		expect(screen.queryByText("git.publish.empty-state.title")).toBeNull();
	});

	it("leaves a skill opened from the panel in place when the panel closes", () => {
		const view = render(createElement(PublishPanelContent));
		mockShownView = { isDefault: false, component: () => null };
		mockSetDefaultView.mockClear();

		mockIsPanelOpen = false;
		view.rerender(createElement(PublishPanelContent));

		expect(mockSetDefaultView).not.toHaveBeenCalled();
	});

	it("closes a view the panel opened itself and reads the article again", () => {
		const view = render(createElement(PublishPanelContent));
		mockShownView = { isDefault: false, component: () => null };
		fireEvent.click(screen.getByText("article.md"));
		mockSetDefaultView.mockClear();

		mockIsPanelOpen = false;
		view.rerender(createElement(PublishPanelContent));

		expect(mockSetDefaultView).toHaveBeenCalled();
		expect(ArticleUpdaterService.update).toHaveBeenCalled();
	});

	it("keeps the published changes visible while the panel closing animation runs", () => {
		const view = render(createElement(PublishPanelContent));

		mockIsPanelOpen = false;
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: null,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		view.rerender(createElement(PublishPanelContent));

		expect(screen.getByText("article.md")).not.toBeNull();
		expect(screen.queryByText("git.publish.empty-state.title")).toBeNull();
	});

	describe("сводка в строке «Выбрать все»", () => {
		const resource = (name: string, status: FileStatus) => ({
			type: "resource" as const,
			name,
			filepath: { new: `docs/resources/${name}`, old: `docs/resources/${name}` },
			parentPath: { path: "article.md", oldPath: "article.md" },
			overview: { added: 0, removed: 0, isLfs: false, size: 1, status },
			isChanged: true,
			hasChilds: false,
			indent: 2,
		});

		const treeWithResources: DiffTree = {
			overview: { added: 2, deleted: 1, modified: 1 },
			data: [
				{ type: "node", breadcrumbs: [], logicpath: "docs", hasChilds: true, indent: 0 },
				{ ...diffTree.data[0], indent: 1, hasChilds: true } as DiffTree["data"][number],
				resource("new.png", FileStatus.new),
				resource("other.png", FileStatus.new),
				resource("old.png", FileStatus.delete),
			],
		};

		const lastOverview = () => mockSelectAllRow.mock.calls.at(-1)[0].overview;

		beforeEach(() => {
			mockUsePublishDiffEntries.mockReturnValue({
				diffTree: treeWithResources,
				isEntriesLoading: false,
				isEntriesReady: true,
				resetDiffTree: jest.fn(),
			});
		});

		it("без расширенного режима считает только видимые строки", () => {
			render(createElement(PublishPanelContent));

			expect(lastOverview()).toEqual({ added: 0, deleted: 0, modified: 1 });
		});

		it("в расширенном режиме считает и ресурсы статьи", () => {
			mockExtendedMode = true;
			render(createElement(PublishPanelContent));

			expect(lastOverview()).toEqual({ added: 2, deleted: 1, modified: 1 });
		});
	});

	it("keeps the footer of a going publish mounted while the diff is read again", async () => {
		const publish = jest.fn(() => new Promise<boolean>(() => undefined));
		mockUsePublish.mockReturnValue({
			isPublishing: false,
			message: "Update article",
			publish,
			setMessage: jest.fn(),
		});
		const view = render(createElement(PublishPanelContent));
		await act(async () => {
			fireEvent.click(screen.getByTestId("publish-footer"));
		});
		const footer = screen.getByTestId("publish-footer");

		// The publish has committed, so no change is left; the sync before its second push reads the diff again.
		mockUsePublish.mockReturnValue({
			isPublishing: true,
			message: "Update article",
			publish,
			setMessage: jest.fn(),
		});
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: null,
			isEntriesLoading: true,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});
		view.rerender(createElement(PublishPanelContent));

		expect(screen.getByTestId("publish-footer")).toBe(footer);
		expect(screen.getByText("article.md")).not.toBeNull();
	});

	it("leaves room for a going publish under the empty state", () => {
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: null,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		render(createElement(PublishPanelContent));

		expect(screen.getByText("git.publish.empty-state.title")).not.toBeNull();
		expect(screen.getByTestId("running-publish")).not.toBeNull();
		expect(screen.queryByTestId("publish-footer")).toBeNull();
	});

	it("waits for a running healthcheck and then publishes, leaving the verdict to the server", async () => {
		const publish = jest.fn(() => Promise.resolve(false));
		mockUsePublish.mockReturnValue({
			isPublishing: false,
			message: "Update article",
			publish,
			setMessage: jest.fn(),
		});
		mockHealth = { status: "loading" };
		const view = render(createElement(PublishPanelContent));

		await act(async () => {
			fireEvent.click(screen.getByTestId("publish-footer"));
		});
		expect(publish).not.toHaveBeenCalled();
		expect(screen.getByTestId("publish-tree").getAttribute("data-can-discard")).toBe("false");

		mockHealth = { status: "ready", data: { code: "protected-branch" } };
		await act(async () => {
			view.rerender(createElement(PublishPanelContent));
		});

		expect(publish).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("publish-footer").getAttribute("data-protected-branch")).toBe("true");
	});

	it("waits for the fetch triggered by saving the article during the final check", async () => {
		const publish = jest.fn(async () => true);
		mockUsePublish.mockReturnValue({ isPublishing: false, message: "m", publish, setMessage: jest.fn() });
		await act(async () => {
			render(createElement(PublishPanelContent));
		});
		let finishFetch!: () => void;
		mockCheckHealth.mockImplementationOnce(() => new Promise<void>((resolve) => (finishFetch = resolve)));
		mockBeforeArticleCheck.mockImplementationOnce(() =>
			GitIndexService.events.emitSync("index-changed", { catalogName: "docs", changed: 1 }),
		);
		await act(async () => {
			fireEvent.click(screen.getByTestId("publish-footer"));
		});
		expect(finishFetch).toBeDefined();
		expect(publish).not.toHaveBeenCalled();
		await act(async () => finishFetch());
		expect(publish).toHaveBeenCalledTimes(1);
	});

	it("publishes on a reported conflict: the publish sync resolves it", async () => {
		const publish = jest.fn(() => Promise.resolve(true));
		mockUsePublish.mockReturnValue({
			isPublishing: false,
			message: "Update article",
			publish,
			setMessage: jest.fn(),
		});
		mockHealth = { status: "ready", data: { code: "has-git-conflicts" } };
		render(createElement(PublishPanelContent));

		expect(screen.getByTestId("publish-footer").getAttribute("data-git-conflicts")).toBe("true");
		await act(async () => {
			fireEvent.click(screen.getByTestId("publish-footer"));
		});
		expect(publish).toHaveBeenCalledTimes(1);
		expect(mockCheckHealth).toHaveBeenCalledTimes(1);
	});

	describe("article check", () => {
		const titleError = new Map([["article.md", [{ group: "title", level: "error", value: "Add a title" }]]]);
		const ready = () => {
			mockHealth = { status: "ready", data: { code: "ok" } };
			mockUsePublishDiffEntries.mockReturnValue({
				diffTree,
				isEntriesLoading: false,
				isEntriesReady: true,
				resetDiffTree: jest.fn(),
			});
		};
		afterEach(() => {
			mockArticleCheck = { state: "done", problems: new Map() };
		});

		it("blocks publishing while a selected article has an error and says why", () => {
			ready();
			mockArticleCheck = { state: "done", problems: titleError };
			render(createElement(PublishPanelContent));
			const footer = screen.getByTestId("publish-footer");
			expect(footer.getAttribute("data-disabled")).toBe("true");
			expect(footer.getAttribute("data-reason")).toBe("disabled-reason.publish-article-errors");
		});

		it("blocks publishing until the first check answers", () => {
			ready();
			mockArticleCheck = { state: "checking", problems: new Map() };
			render(createElement(PublishPanelContent));
			expect(screen.getByTestId("publish-footer").getAttribute("data-reason")).toBe(
				"disabled-reason.publish-checking",
			);
		});

		it("does not block on a check that did not finish", () => {
			ready();
			mockArticleCheck = { state: "failed", problems: new Map() };
			render(createElement(PublishPanelContent));
			expect(screen.getByTestId("publish-footer").getAttribute("data-disabled")).toBe("false");
		});

		it("does not publish when the check of a save made just before the click finds an error", async () => {
			ready();
			const publish = jest.fn(() => Promise.resolve(true));
			mockUsePublish.mockReturnValue({ isPublishing: false, message: "m", publish, setMessage: jest.fn() });
			mockArticleCheck = { state: "done", problems: new Map(), waitResult: titleError };
			render(createElement(PublishPanelContent));
			await act(async () => {
				fireEvent.click(screen.getByTestId("publish-footer"));
			});
			expect(publish).not.toHaveBeenCalled();
		});
	});

	it("keeps the completed publication visible before closing the panel", () => {
		jest.useFakeTimers();
		render(createElement(PublishPanelContent));
		const onPublished = mockUsePublish.mock.calls.at(-1)?.[0].onPublished;
		if (!onPublished) throw new Error("Publish completion callback is missing");

		act(() => onPublished());

		expect(screen.getByTestId("publish-footer").getAttribute("data-is-publishing")).toBe("true");
		expect(mockSetIsOpen).not.toHaveBeenCalled();

		act(() => jest.advanceTimersByTime(PUBLISH_COMPLETED_HOLD_MS - 1));
		expect(mockSetIsOpen).not.toHaveBeenCalled();

		act(() => jest.advanceTimersByTime(1));
		expect(mockSetIsOpen).toHaveBeenCalledWith("publish", false);
		jest.useRealTimers();
	});

	it("does not show empty state when diffTree is empty but git conflicts exist", () => {
		mockHealth = {
			status: "ready",
			data: {
				code: "has-git-conflicts",
				conflicts: [{ count: 1, kind: "file", path: "fallback.md" }],
			},
		};
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: { data: [], overview: { added: 0, deleted: 0, modified: 0 } } as never,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		render(createElement(PublishPanelContent));

		expect(screen.queryByText("git.publish.empty-state.title")).toBeNull();
	});

	it("forwards health conflict paths and blocks publishing a colliding sibling", () => {
		mockSelectedFiles = new Set(["guide.md"]);
		mockHealth = {
			status: "ready",
			data: {
				canPublishAround: true,
				code: "has-unresolved-article-conflicts",
				conflicts: [
					{ count: 1, path: "article.md" },
					{ count: 1, kind: "file", path: "guide/_index.md" },
				],
			},
		};

		render(createElement(PublishPanelContent));

		expect(mockUsePublishSelectionArgs.mock.calls.at(-1)?.[0].conflictPaths).toEqual(
			new Set(["article.md", "guide/_index.md"]),
		);
		expect(mockPublishTreeConflictPaths.mock.calls.at(-1)?.[0]).toEqual(new Set(["article.md", "guide/_index.md"]));
		const footer = screen.getByTestId("publish-footer");
		expect(footer.getAttribute("data-disabled")).toBe("true");
		expect(footer.getAttribute("data-reason")).toBe("disabled-reason.publish-unresolved-conflicts");
	});

	it("opens ArticleConflictFileView directly for conflicted markdown items with file conflict kind", () => {
		mockHealth = {
			status: "ready",
			data: {
				code: "has-unresolved-article-conflicts",
				conflicts: [
					{ count: 1, path: "regular-conflict.md" },
					{ count: 1, kind: "file", path: "fallback-conflict.md" },
				],
			},
		};
		const conflictTree: DiffTree = {
			overview: { added: 0, deleted: 0, modified: 0 },
			data: [
				{
					type: "item",
					name: "fallback-conflict.md",
					pathname: "fallback-conflict.md",
					logicpath: "fallback-conflict.md",
					filepath: { new: "fallback-conflict.md", old: "fallback-conflict.md" },
					overview: { added: 0, removed: 0, isLfs: false, size: 1, status: FileStatus.conflict },
					isChanged: true,
					resources: [],
					hasChilds: false,
					indent: 0,
				},
				{
					type: "item",
					name: "regular-conflict.md",
					pathname: "regular-conflict.md",
					logicpath: "regular-conflict.md",
					filepath: { new: "regular-conflict.md", old: "regular-conflict.md" },
					overview: { added: 0, removed: 0, isLfs: false, size: 1, status: FileStatus.conflict },
					isChanged: true,
					resources: [],
					hasChilds: false,
					indent: 0,
				},
			],
		};
		mockUsePublishDiffEntries.mockReturnValue({
			diffTree: conflictTree,
			isEntriesLoading: false,
			isEntriesReady: true,
			resetDiffTree: jest.fn(),
		});

		render(createElement(PublishPanelContent));

		fireEvent.click(screen.getByText("fallback-conflict.md"));
		expect(mockSetView).toHaveBeenCalledTimes(1);
		expect(mockSetArticleDiffView).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText("regular-conflict.md"));
		expect(mockSetView).toHaveBeenCalledTimes(1);
		expect(mockSetArticleDiffView).toHaveBeenCalledTimes(1);
	});
});
