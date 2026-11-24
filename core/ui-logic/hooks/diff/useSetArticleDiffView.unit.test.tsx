/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

const mockPushPath = jest.fn();
const mockSetView = jest.fn();
const mockResourceView = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setView: mockSetView },
}));
jest.mock("@ext/git/actions/Publish/logic/useResourceView", () => ({
	useResourceView: (props: unknown) => mockResourceView(props),
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useDiffMode", () => ({
	useDiffMode: () => ({ isWysiwyg: true }),
}));

jest.mock("@ext/git/core/Diff/components/ProviderArticleDiffView", () => ({
	__esModule: true,
	default: () => null,
}));

import type { DiffFlattenTreeItemType } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { renderHook } from "@testing-library/react";
import useSetArticleDiffView from "./useSetArticleDiffView";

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
