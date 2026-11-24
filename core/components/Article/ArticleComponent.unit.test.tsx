/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { ArticleComponent } from "@components/Article/ArticleComponent";
import { render, screen } from "@testing-library/react";

jest.mock("@components/Article/ArticleEditRenderer", () => ({
	__esModule: true,
	default: () => <div data-testid="edit-renderer" />,
}));

jest.mock("@components/Article/ArticleMarkdownRenderer", () => ({
	ArticleMarkdownRenderer: () => <div data-testid="markdown-renderer" />,
}));

jest.mock("@components/Article/ArticleReadRenderer", () => ({
	ArticleReadRenderer: () => <div data-testid="read-renderer" />,
}));

jest.mock("@ext/git/core/Diff/components/ArticleDiffViewWrapper", () => ({
	__esModule: true,
	default: () => <div data-testid="legacy-diff-renderer" />,
}));

jest.mock("@ext/git/core/Diff/logic/live/liveDiffStore", () => ({
	isLiveDiffPage: () => false,
}));

test("keeps a markdown diff in the article markdown renderer", () => {
	render(
		<ArticleComponent
			data={
				{
					mode: "markdown",
					diff: { sideBarData: {} },
				} as never
			}
			isReadOnly={false}
		/>,
	);

	expect(screen.getByTestId("markdown-renderer")).toBeTruthy();
	expect(screen.queryByTestId("legacy-diff-renderer")).toBeNull();
});
