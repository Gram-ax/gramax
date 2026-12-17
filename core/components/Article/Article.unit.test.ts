/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import Article from "@components/Article/Article";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { render } from "@testing-library/react";
import { createElement } from "react";

const mockDiffWrapper = jest.fn((_props: { isReadOnly: boolean }) => null);

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { isArticle: true, conf: { isReadOnly: false } } },
}));
jest.mock("@core-ui/hooks/useCtrlKeyLinkHandler", () => ({ useCtrlKeyLinkHandler: () => undefined }));
jest.mock("@core-ui/hooks/useScrollToArticleAnchor", () => ({ __esModule: true, default: () => undefined }));
jest.mock("@ext/article/hooks/useAutoFocusArticle", () => ({ useAutoFocusArticle: () => undefined }));
jest.mock("@components/Article/ArticlePageError", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/Article/ArticleEditRenderer", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/Article/ArticleMarkdownRenderer", () => ({ ArticleMarkdownRenderer: () => null }));
jest.mock("@components/Article/ArticleReadRenderer", () => ({ ArticleReadRenderer: () => null }));
jest.mock("@ext/git/core/Diff/components/ArticleDiffViewWrapper", () => ({
	__esModule: true,
	default: (props: { isReadOnly: boolean }) => mockDiffWrapper(props),
}));

const pageWithDiff = (mode: ArticlePageData["mode"], status: FileStatus) =>
	({ mode, diff: { sideBarData: { data: { status } } } }) as unknown as ArticlePageData;

const diffIsReadOnly = (mode: ArticlePageData["mode"], status: FileStatus) => {
	mockDiffWrapper.mockClear();
	render(createElement(Article, { data: pageWithDiff(mode, status) as never }));
	return mockDiffWrapper.mock.calls[0][0].isReadOnly;
};

describe("Article", () => {
	test("opens the diff of a page served read-only without editing", () => {
		// A top-level group of the tools catalog: the publish panel turns its page into a diff, and an
		// editable title there is saved into a group that cannot change.
		expect(diffIsReadOnly("read", FileStatus.current)).toBe(true);
	});

	test("keeps the diff of an editable page editable", () => {
		expect(diffIsReadOnly("edit", FileStatus.new)).toBe(false);
	});
});
