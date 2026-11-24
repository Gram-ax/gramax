import { renderHook } from "@testing-library/react";
import { useLinksSectionData } from "./LinksSection";

const mockArticleLinks = jest.fn(() => []);
const mockCloudState = jest.fn(() => undefined);
const mockHasQuizNavigation = jest.fn(() => false);
const mockEditorQuestions = jest.fn(() => []);

jest.mock("@components/Layouts/layoutComponents", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@core-ui/getRigthSidebarLinks", () => ({
	useGetArticleLinks: () => mockArticleLinks(),
	getCatalogLinks: () => [],
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { cloudServiceUrl: "https://cloud.example" } } },
}));
jest.mock("@core-ui/ContextServices/CloudState", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return mockCloudState();
		},
	},
}));
jest.mock("@ext/quiz/components/QuizNavigationInfo", () => ({ QuizNavigationInfo: () => null }));
jest.mock("@ext/quiz/components/EditorQuizNavigation", () => ({ EditorQuizNavigation: () => null }));
jest.mock("@ext/quiz/hooks/useEditorQuizQuestions", () => ({ useEditorQuizQuestions: () => mockEditorQuestions() }));
jest.mock("@ext/quiz/hooks/useHasQuizNavigation", () => ({ useHasQuizNavigation: () => mockHasQuizNavigation() }));
jest.mock("@ext/static/components/PublishStatusPanel", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));

describe("useLinksSectionData", () => {
	it("has no content when the cloud is configured but the catalog is not published", () => {
		mockCloudState.mockReturnValue({ catalogVersion: undefined });

		expect(renderHook(useLinksSectionData).result.current.hasContent).toBe(false);
	});

	it("has content once the catalog is published to the cloud", () => {
		mockCloudState.mockReturnValue({ catalogVersion: "2026-10-05" });

		expect(renderHook(useLinksSectionData).result.current.hasContent).toBe(true);
	});

	it("has content when the article has quiz navigation", () => {
		mockCloudState.mockReturnValue(undefined);
		mockHasQuizNavigation.mockReturnValueOnce(true);

		expect(renderHook(useLinksSectionData).result.current.hasContent).toBe(true);
	});

	it("has content when the edited article has questions", () => {
		mockCloudState.mockReturnValue(undefined);
		mockEditorQuestions.mockReturnValueOnce([{ id: "q", title: "Q", required: false }]);

		expect(renderHook(useLinksSectionData).result.current.hasContent).toBe(true);
	});
});
