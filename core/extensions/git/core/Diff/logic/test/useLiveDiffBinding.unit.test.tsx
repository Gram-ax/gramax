/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { ArticleDiffData } from "@core/SitePresenter/types/ArticlePage";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { DiffStoreProvider, useDiff } from "@core-ui/stores/DiffStore/DiffStore.provider";
import { useResetArticleView } from "@ext/git/core/Diff/logic/hooks/useResetArticleView";
import { type LiveDiffSession, useLiveDiffStore } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { useLiveDiffBinding } from "@ext/git/core/Diff/logic/live/useLiveDiffBinding";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, render } from "@testing-library/react";

const mockEnableLiveDiff = jest.fn();

jest.mock("@ext/git/core/Diff/logic/live/liveDiffStore", () => ({
	...jest.requireActual("@ext/git/core/Diff/logic/live/liveDiffStore"),
	enableLiveDiff: (...args: unknown[]) => mockEnableLiveDiff(...args),
}));

const mockRoute = { path: "/catalog/article" };

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ path: mockRoute.path, basePath: "", query: {}, pushQuery: jest.fn() }),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "gramax" } }),
}));

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: jest.fn() },
}));

const diffOf = (path: string): ArticleDiffData =>
	({
		sideBarData: { data: { filePath: { path }, status: FileStatus.modified } },
		scope: null,
		oldScope: "HEAD",
	}) as unknown as ArticleDiffData;

const onSession = () =>
	({
		id: 1,
		key: "a",
		catalogName: "gramax",
		articlePath: "gramax/docs/a.md",
		oldScope: "HEAD",
		view: "wysiwyg",
		path: "/catalog/article",
		status: "on",
		data: diffOf("docs/a.md"),
	}) as LiveDiffSession;

const Binding = ({ articlePath }: { articlePath: string }) => {
	useLiveDiffBinding({ articlePath, view: "wysiwyg" });
	return null;
};

const StoredDiff = () => <span data-testid="stored">{useDiff()?.sideBarData ? "diff" : "none"}</span>;

const tree = (diff: ArticleDiffData | undefined, articlePath: string | null) => (
	<DiffStoreProvider diff={diff}>
		<StoredDiff />
		{articlePath && <Binding articlePath={articlePath} />}
	</DiffStoreProvider>
);

describe("useLiveDiffBinding and the diff store", () => {
	beforeEach(() => {
		mockEnableLiveDiff.mockClear();
		mockRoute.path = "/catalog/article";
		useLiveDiffStore.setState({ session: null, generation: 0, attached: false });
	});

	it("enables the diff from page data that belongs to this article", () => {
		render(tree(diffOf("docs/a.md"), "gramax/docs/a.md"));
		expect(mockEnableLiveDiff).toHaveBeenCalledTimes(1);
	});

	it("does not enable the diff from data left by another article", () => {
		render(tree(diffOf("docs/a.md"), "gramax/docs/b.md"));
		expect(mockEnableLiveDiff).not.toHaveBeenCalled();
	});

	it("waits for its own data when the store still holds the previous article's", () => {
		const view = render(tree(diffOf("docs/a.md"), "gramax/docs/b.md"));
		expect(mockEnableLiveDiff).not.toHaveBeenCalled();

		act(() => view.rerender(tree(diffOf("docs/b.md"), "gramax/docs/b.md")));
		expect(mockEnableLiveDiff).toHaveBeenCalledTimes(1);
		expect(mockEnableLiveDiff.mock.calls[0][0]).toMatchObject({ articlePath: "gramax/docs/b.md" });
	});

	it("closes the session but stays attached when the open article is renamed in place", () => {
		const view = render(tree(undefined, "gramax/docs/a.md"));
		act(() => useLiveDiffStore.setState({ session: onSession() }));
		expect(useLiveDiffStore.getState().attached).toBe(true);

		mockRoute.path = "/catalog/renamed";
		act(() => view.rerender(tree(undefined, "gramax/docs/renamed.md")));
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(useLiveDiffStore.getState().attached).toBe(true);

		act(() => view.rerender(tree(undefined, null)));
		expect(useLiveDiffStore.getState().attached).toBe(false);
	});

	it("clears the stored diff when the editor with a session goes away", () => {
		useLiveDiffStore.setState({
			session: {
				id: 1,
				key: "a",
				catalogName: "gramax",
				articlePath: "gramax/docs/a.md",
				oldScope: "HEAD",
				view: "wysiwyg",
				path: "/catalog/article",
				status: "on",
				data: diffOf("docs/a.md"),
			} as LiveDiffSession,
		});
		const view = render(tree(undefined, null));
		act(() => view.rerender(tree(undefined, "gramax/docs/a.md")));
		expect(view.getByTestId("stored").textContent).toBe("diff");

		act(() => view.rerender(tree(undefined, null)));
		expect(view.getByTestId("stored").textContent).toBe("none");
	});

	it("keeps a file view that replaced the article while the article's live diff was on", () => {
		const FileView = () => {
			useResetArticleView();
			return null;
		};
		const view = render(tree(undefined, "gramax/docs/a.md"));
		act(() => useLiveDiffStore.setState({ session: onSession() }));
		expect(view.getByTestId("stored").textContent).toBe("diff");
		jest.mocked(ArticleViewService.setDefaultView).mockClear();

		act(() =>
			view.rerender(
				<DiffStoreProvider diff={undefined}>
					<StoredDiff />
					<FileView />
				</DiffStoreProvider>,
			),
		);

		expect(view.getByTestId("stored").textContent).toBe("none");
		expect(ArticleViewService.setDefaultView).not.toHaveBeenCalled();
	});
});
