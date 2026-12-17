import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { VIEWPORT_PADDING } from "../../../../ui-kit/lib/floating";
import { RIGHT_NAVIGATION_WIDTH } from "./constants";
import { RightNavigationTopContent } from "./RightNavigaitonTop";

jest.mock("./SearchToolbar", () => ({
	SearchToolbar: () => jest.requireActual<typeof import("react")>("react").createElement("div", null, "search"),
}));
let mockShareMounts = 0;
jest.mock("./SharePopover/ShareComponent", () => ({
	ShareComponent: () => {
		const react = jest.requireActual<typeof import("react")>("react");
		react.useEffect(() => {
			mockShareMounts++;
		}, []);
		return react.createElement("div", null, "share");
	},
}));
jest.mock("./ThemeButton", () => ({
	ThemeButton: () => jest.requireActual<typeof import("react")>("react").createElement("div", null, "theme"),
}));
jest.mock("./ContentLanguageToolbar", () => ({
	ContentLanguageToolbar: () =>
		jest.requireActual<typeof import("react")>("react").createElement("div", null, "mobile-actions"),
}));
jest.mock("@ext/settings/components/UserMenu", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => jest.requireActual<typeof import("react")>("react").createElement("div", null, "user"),
}));
jest.mock("@ext/enterprise-cloud/components/SignInOut/GesCloudSignInOut", () => ({
	GesCloudSignInOut: () =>
		jest.requireActual<typeof import("react")>("react").createElement("div", null, "ges-cloud-user"),
}));

describe("RightNavigationTopContent", () => {
	it("renders controls for both CSS-responsive presentations", () => {
		render(createElement(RightNavigationTopContent, { isEnterprise: false, isGesCloudMode: false }));

		const controls = screen.getByTestId("right-navigation-top-controls");
		// `top` is not asserted: it is a `calc()` over `--catalog-titlebar-offset-right`, which jsdom drops.
		expect(controls.parentElement?.style.right).toBe(`${VIEWPORT_PADDING}px`);
		expect(controls.style.width).toBe("");
		expect(controls.style.getPropertyValue("--right-navigation-width")).toBe(`${RIGHT_NAVIGATION_WIDTH}px`);
		expect(screen.getByText("search")).toBeTruthy();
		expect(
			screen.getByText("share").compareDocumentPosition(screen.getByText("search")) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(screen.getByText("theme")).toBeTruthy();
		expect(screen.queryByText("user")).toBeNull();
		expect(screen.getByText("mobile-actions")).toBeTruthy();
	});

	it("replaces theme with the user menu for enterprise", () => {
		render(createElement(RightNavigationTopContent, { isEnterprise: true, isGesCloudMode: false }));

		expect(screen.getByText("search")).toBeTruthy();
		expect(screen.getByText("user")).toBeTruthy();
		expect(screen.queryByText("theme")).toBeNull();
		expect(screen.getByText("mobile-actions")).toBeTruthy();
		expect(screen.getByTestId("right-navigation-top-controls").style.width).toBe("");
	});

	it("keeps only the account control for a catalog that is not there", () => {
		render(
			createElement(RightNavigationTopContent, {
				catalogNotFound: true,
				isEnterprise: false,
				isGesCloudMode: false,
			}),
		);

		expect(screen.getByText("theme")).toBeTruthy();
		expect(screen.queryByText("search")).toBeNull();
		expect(screen.queryByText("mobile-actions")).toBeNull();
	});

	it("starts sharing afresh in another catalog, leaving no drafts of the previous one", () => {
		mockShareMounts = 0;
		const content = (catalogName: string) =>
			createElement(RightNavigationTopContent, { catalogName, isEnterprise: true, isGesCloudMode: false });
		const { rerender } = render(content("a"));
		rerender(content("a"));
		expect(mockShareMounts).toBe(1);
		rerender(content("b"));
		expect(mockShareMounts).toBe(2);
	});

	it("replaces theme with the GES Cloud user menu in GES Cloud mode", () => {
		render(createElement(RightNavigationTopContent, { isEnterprise: false, isGesCloudMode: true }));

		expect(screen.getByText("ges-cloud-user")).toBeTruthy();
		expect(screen.queryByText("user")).toBeNull();
		expect(screen.queryByText("theme")).toBeNull();
	});
});
