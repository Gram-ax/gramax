/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

const mockPushPath = jest.fn();
const mockSetView = jest.fn();
const mockResourceView = jest.fn();
let mockIsMarkdown = false;

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushPath: mockPushPath, setPreventNextPushRefresh: jest.fn() }),
}));
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setView: mockSetView, useArticleDefaultStyles: true, setDefaultView: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/useResourceView", () => ({
	useResourceView: (props: unknown) => mockResourceView(props),
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useDiffMode", () => ({
	useDiffMode: () => ({ isWysiwyg: !mockIsMarkdown, isMarkdown: mockIsMarkdown }),
}));

jest.mock("@ext/git/core/Diff/components/ProviderArticleDiffView", () => ({
	__esModule: true,
	default: () => null,
}));

import {
	getLiveDiffState,
	setLiveDiffState,
	setPreferredDiffEnabled,
} from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import type { DiffFlattenTreeItemType } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { renderHook } from "@testing-library/react";
import useSetArticleDiffView from "./useSetArticleDiffView";

beforeEach(() => {
	mockPushPath.mockClear();
	mockIsMarkdown = false;
	setPreferredDiffEnabled(true);
	setLiveDiffState(false, undefined);
});

const makeItem = (pathname: string): DiffFlattenTreeItemType => ({
	type: "item",
	name: "Article",
	logicpath: pathname,
	filepath: { new: "article.md", old: "article.md" },
	overview: { added: 1, removed: 0, isLfs: false, size: 0, status: FileStatus.modified },
	isChanged: true,
	resources: [],
	hasChilds: false,
	indent: 0,
	pathname,
});

it.each(["fragment", "template"] as const)("opens a changed %s at the requested commits", (type) => {
	const file = `.gramax/${type}s/example.md`;
	const fragment: DiffFlattenTreeItemType = {
		type: "item",
		name: "Example",
		logicpath: file,
		filepath: { new: file, old: file },
		provider: { type, id: "example" },
		overview: { added: 1, removed: 1, isLfs: false, size: 0, status: FileStatus.modified },
		isChanged: true,
		resources: [],
		hasChilds: false,
		indent: 0,
	};
	const newScope = { commit: "source" };
	const oldScope = { commit: "base" };
	const { result } = renderHook(() => useSetArticleDiffView(newScope, oldScope));

	result.current(fragment);

	expect(mockPushPath).not.toHaveBeenCalled();
});

it("stores diff off without URL params on live catalog", () => {
	mockIsMarkdown = true;
	setPreferredDiffEnabled(false);

	const { result } = renderHook(() => useSetArticleDiffView(undefined, { commit: "base" }));
	result.current(makeItem("catalog/article"));

	expect(getLiveDiffState()).toEqual({
		liveDiffEnabled: false,
		liveOldScope: undefined,
		liveCatalogName: undefined,
	});
	expect(mockPushPath).toHaveBeenCalledWith("catalog/article", {});
});

it("stores diff on without URL params on live catalog", () => {
	mockIsMarkdown = true;
	setPreferredDiffEnabled(true);

	const { result } = renderHook(() => useSetArticleDiffView(undefined, { commit: "base" }));
	result.current(makeItem("catalog/article"));

	expect(getLiveDiffState()).toEqual({
		liveDiffEnabled: true,
		liveOldScope: "commit-base",
		liveCatalogName: "catalog",
	});
	expect(mockPushPath).toHaveBeenCalledWith("catalog/article", {});
});

it("passes diff=1, oldScope, and markdown mode in URL on commit-scoped catalog", () => {
	mockIsMarkdown = true;
	setPreferredDiffEnabled(true);

	const { result } = renderHook(() => useSetArticleDiffView({ commit: "source" }, { commit: "base" }));
	result.current(makeItem("catalog/article"));

	expect(mockPushPath).toHaveBeenCalledWith("catalog/article", {
		diff: "1",
		mode: "markdown",
		scope: "commit-source",
		oldScope: "commit-base",
	});
});
