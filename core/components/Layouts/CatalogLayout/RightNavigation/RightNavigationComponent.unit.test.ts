import { render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import RightNavigationComponent from "./RightNavigationComponent";

jest.mock("@components/Layouts/CatalogLayout/RightNavigation/RightNavigaitonTop", () => ({
	RightNavigationTop: () => "responsive-navigation-toolbar",
}));

jest.mock("@components/Layouts/CatalogLayout/RightNavigation/RightNavigation", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => "right-navigation",
}));

jest.mock("@components/Layouts/CatalogLayout/RightNavigation/RightNavigationBottom", () => ({
	RightNavigationBottom: () =>
		jest
			.requireActual<typeof import("react")>("react")
			.createElement("div", { "data-testid": "right-navigation-bottom" }, "right-navigation-bottom"),
}));

jest.mock("@components/Layouts/CatalogLayout/RightNavigation/RightNavigationLayout", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) =>
		jest
			.requireActual<typeof import("react")>("react")
			.createElement("div", { "data-testid": "right-navigation-middle" }, children),
}));

jest.mock("@ext/enterprise/feedback/components/ReaderCommentsLinkProvider", () => ({
	ReaderCommentsLinkProvider: ({ children }: { children: ReactNode }) => children,
}));

describe("RightNavigationComponent", () => {
	it("renders one CSS-responsive tree before the viewport is measured", () => {
		render(createElement(RightNavigationComponent));

		expect(screen.getByText("right-navigation")).toBeTruthy();
		expect(screen.getByTestId("right-navigation-bottom")).toBeTruthy();
		expect(screen.getByText("responsive-navigation-toolbar")).toBeTruthy();
		expect(
			screen.getByTestId("right-navigation-middle").contains(screen.getByText("responsive-navigation-toolbar")),
		).toBe(false);
		const expandedNavigation = screen.getByTestId("right-navigation-middle").parentElement;
		expect(expandedNavigation?.contains(screen.getByTestId("right-navigation-bottom"))).toBe(false);
	});
});
