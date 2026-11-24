/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@components/Atoms/FileInput/DiffFileInput/DiffFileInput", () => ({
	__esModule: true,
	default: () => <div>Markdown diff</div>,
}));
jest.mock("@components/Atoms/FileInput/FileInput", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/Atoms/FileInput/hooks/useMonacoLinesRestriction", () => ({
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions", () => ({
	useArticleWideContent: () => ({}),
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("@ext/git/core/Diff/components/DiffModeView", () => ({
	DiffModeView: ({ onContextLoadError }: { onContextLoadError: () => void }) => (
		<button onClick={onContextLoadError} type="button">
			Visual diff
		</button>
	),
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useDiffMode", () => ({
	useDiffMode: () => ({ isMarkdown: true }),
}));

import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { fireEvent, render, screen } from "@testing-library/react";
import ArticleDiffModeView from "./ArticleDiffModeView";

const tree = { type: "doc", content: [] };
const renderDiff = (oldEditTree = tree) =>
	render(
		<ArticleDiffModeView
			articlePath=".gramax/fragments/example.md"
			changeType={FileStatus.modified}
			newContent="new"
			newEditTree={tree}
			oldContent="old"
			oldEditTree={oldEditTree}
			readOnly
			standalone
		/>,
	);

it("shows the visual diff without a source toggle, regardless of the article URL", () => {
	renderDiff();
	expect(screen.getByText("Visual diff")).toBeTruthy();
	expect(screen.getAllByRole("button")).toHaveLength(1);
});

it("falls back to source when the visual context cannot load", () => {
	renderDiff();
	fireEvent.click(screen.getByText("Visual diff"));
	expect(screen.getByText("Markdown diff")).toBeTruthy();
});

it("falls back to source when a changed version has no edit tree", () => {
	renderDiff(null);
	expect(screen.getByText("Markdown diff")).toBeTruthy();
});
