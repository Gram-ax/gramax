import { revisionCatalogStore } from "@ext/git/actions/Revisions/logic/store/RevisionCatalogStore";
import { act, renderHook } from "@testing-library/react";
import { useGotoRevision } from "./useGotoRevision";

type DeferOpts = { onDone: (pathname: string) => void; onFinally: (pathname?: string) => void };

const mockDeferOpts: DeferOpts[] = [];
const mockRouter = { path: "/gx/catalog/article", pushPath: jest.fn() };
const mockPage = { catalogName: "catalog", articlePath: "catalog/article.md" };
const mockEditor = { isDestroyed: false, view: {} };
const mockStopVideoUploadsForRevision = jest.fn();
const mockDisableLiveDiff = jest.fn();
let mockAttached = false;

jest.mock("@core-ui/hooks/useApi", () => ({
	useDeferApi: (opts: DeferOpts) => {
		mockDeferOpts.push(opts);
		return { call: jest.fn() };
	},
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: mockPage.catalogName } }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { ref: { path: mockPage.articlePath } } }),
}));
jest.mock("@ext/git/core/Diff/logic/live/liveDiffStore", () => ({
	disableLiveDiff: (...args: unknown[]) => mockDisableLiveDiff(...args),
	useLiveDiffAttached: () => mockAttached,
}));
jest.mock("@core-ui/stores/EditorStore", () => ({ getEditorStore: () => ({ editor: mockEditor }) }));
jest.mock("@ext/markdown/elements/video/edit/logic/videoUploads", () => ({
	stopVideoUploadsForRevision: (...args: unknown[]) => mockStopVideoUploadsForRevision(...args),
}));

const opening = () => revisionCatalogStore.getState().openingRevision;
const lastDeferOpts = () => mockDeferOpts[mockDeferOpts.length - 1];

describe("useGotoRevision", () => {
	beforeEach(() => {
		mockDeferOpts.length = 0;
		mockRouter.path = "/gx/catalog/article";
		mockRouter.pushPath.mockClear();
		mockDisableLiveDiff.mockClear();
		mockStopVideoUploadsForRevision.mockClear();
		mockPage.catalogName = "catalog";
		mockPage.articlePath = "catalog/article.md";
		mockAttached = false;
		revisionCatalogStore.getState().setOpeningRevision(null);
	});

	it("shows the revision as opening until the page shows the catalog at its commit", () => {
		const { result, rerender } = renderHook(() => useGotoRevision());

		act(() => void result.current("c1"));
		expect(opening()).toBe("c1");

		act(() => lastDeferOpts().onDone("gx/catalog:commit-c1/article"));
		expect(mockStopVideoUploadsForRevision).toHaveBeenCalledWith(mockEditor.view);
		expect(mockRouter.pushPath).toHaveBeenCalledWith("gx/catalog:commit-c1/article", { diff: "1" });
		expect(opening()).toBe("c1");

		mockPage.catalogName = "catalog:commit-c1";
		rerender();
		expect(opening()).toBeNull();
	});

	it("stops showing the revision as opening when it resolves to the page already shown", () => {
		const { result } = renderHook(() => useGotoRevision());

		act(() => void result.current("head"));
		act(() => lastDeferOpts().onDone("gx/catalog/article"));

		expect(mockStopVideoUploadsForRevision).not.toHaveBeenCalled();
		expect(opening()).toBeNull();
	});

	it("stops showing the revision as opening when the newest one turns the live diff off", () => {
		mockAttached = true;
		const { result } = renderHook(() => useGotoRevision());

		act(() => void result.current("head"));
		act(() => lastDeferOpts().onDone("gx/catalog/other"));

		expect(mockDisableLiveDiff).toHaveBeenCalledWith(mockRouter);
		expect(opening()).toBeNull();
	});

	it("navigates to live pathname instead of disableLiveDiff when exiting a catalog revision in markdown mode", () => {
		mockAttached = true;
		mockRouter.path = "/gx/catalog:commit-c1/article";
		mockPage.catalogName = "catalog:commit-c1";
		const { result, rerender } = renderHook(() => useGotoRevision());

		act(() => void result.current("HEAD"));
		act(() => lastDeferOpts().onDone("gx/catalog/article"));

		expect(mockDisableLiveDiff).not.toHaveBeenCalled();
		expect(mockRouter.pushPath).toHaveBeenCalledWith("gx/catalog/article");
		expect(opening()).toBe("HEAD");

		mockPage.catalogName = "catalog";
		rerender();
		expect(opening()).toBeNull();
	});

	it("stops showing the revision as opening when the request ends without a page", () => {
		const { result } = renderHook(() => useGotoRevision());

		act(() => void result.current("c1"));
		act(() => lastDeferOpts().onFinally(undefined));

		expect(opening()).toBeNull();
	});

	it("leaves a revision another row opened since", () => {
		const first = renderHook(() => useGotoRevision());
		const firstOpts = lastDeferOpts();
		const second = renderHook(() => useGotoRevision());

		act(() => void first.result.current("c1"));
		act(() => void second.result.current("c2"));
		act(() => firstOpts.onFinally(undefined));

		expect(opening()).toBe("c2");
	});
});
