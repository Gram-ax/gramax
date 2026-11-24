import { render } from "@testing-library/react";
import { createElement } from "react";
import { ContentLanguageToolbar } from "./ContentLanguageToolbar";

let mockIsLanguageVisible = false;
let mockHasNavigationContent = false;

jest.mock("@ext/localization/actions/useContentLanguageVisibility", () => ({
	useContentLanguageVisibility: () => mockIsLanguageVisible,
}));

jest.mock("@ext/localization/actions/SwitchContentLanguage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("./useCollapsedRightNavigationContent", () => ({
	useCollapsedRightNavigationContent: () => ({ hasContent: mockHasNavigationContent }),
}));

jest.mock("./CollapsedRightNavigation", () => ({
	CollapsedRightNavigation: () => null,
}));

describe("ContentLanguageToolbar", () => {
	beforeEach(() => {
		mockIsLanguageVisible = false;
		mockHasNavigationContent = false;
	});

	it("renders no toolbar when it has nothing to show", () => {
		const { container } = render(createElement(ContentLanguageToolbar));

		expect(container.firstChild).toBeNull();
	});

	it("renders the toolbar for the language switch alone", () => {
		mockIsLanguageVisible = true;

		const { container } = render(createElement(ContentLanguageToolbar));

		expect(container.firstChild).not.toBeNull();
	});

	it("renders the toolbar for the collapsed navigation alone", () => {
		mockHasNavigationContent = true;

		const { container } = render(createElement(ContentLanguageToolbar));

		expect(container.firstChild).not.toBeNull();
	});
});
