import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { link, resetNavigationTreeStore, seedTree } from "../../hooks/tests/navigationTreeStoreTestUtils";
import { navigationTreeStore } from "../../store/navigationTreeStore";
import { SideMenuItemContent } from "./SideMenuItemContent";

const mockHandleItemClick = jest.fn();

jest.mock("@core-ui/hooks/useHandleItemClick", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => mockHandleItemClick,
}));
jest.mock("@core-ui/ContextServices/IsMac", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: true },
}));
jest.mock("@components/Atoms/Link", () => {
	const { Link: WouterLink } = jest.requireActual("wouter");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: ({ href, ...props }: { href: { pathname: string }; children: ReactNode }) => (
			<WouterLink {...props} href={href.pathname} />
		),
	};
});
jest.mock("@ui-kit/Dropdown", () => ({ isInDropdown: () => false }));
jest.mock("@ui-kit/Tooltip", () => ({
	TextOverflowTooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock("./NavigationIndicator", () => ({ NavigationIndicator: () => null }));
jest.mock("./NavigationItemCommentCounter", () => ({ NavigationItemCommentCounter: () => null }));
jest.mock("./NavigationTreeItemActions", () => ({ NavigationTreeItemActions: () => null }));

const data = { title: "Archive", pathname: "/archive", ref: { path: "archive" } } as ItemLink;

const nestedRow = () => {
	render(
		<SideMenuItemContent
			data={data}
			isCategory={false}
			isMultiSelected={false}
			isNested
			isSelected={false}
			level={2}
			onSelect={() => undefined}
		/>,
	);
	return screen.getByRole("link", { name: "Archive" });
};

describe("A nested navigation row rendered as a link", () => {
	beforeEach(() => {
		mockHandleItemClick.mockClear();
		window.history.pushState({}, "", "/start");
		resetNavigationTreeStore();
		seedTree([link("parent", [link("archive")])]);
		navigationTreeStore.getState().setMultiSelectEnabled(true);
	});

	test("is selected by a Cmd click that never reaches the link", () => {
		const anchor = nestedRow();

		const notPrevented = fireEvent.click(anchor, { metaKey: true });

		expect(notPrevented).toBe(false);
		expect(navigationTreeStore.getState().multiSelectedIds.has("archive")).toBe(true);
		expect(window.location.pathname).toBe("/start");
		expect(mockHandleItemClick).not.toHaveBeenCalled();
	});

	test("is left to the browser on a Cmd click while multi-select is disabled", () => {
		navigationTreeStore.getState().setMultiSelectEnabled(false);
		const anchor = nestedRow();

		const notPrevented = fireEvent.click(anchor, { metaKey: true });

		expect(notPrevented).toBe(true);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	test("opens through the link on a plain click", () => {
		const anchor = nestedRow();

		fireEvent.click(anchor);

		expect(mockHandleItemClick).toHaveBeenCalledTimes(1);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});
});
