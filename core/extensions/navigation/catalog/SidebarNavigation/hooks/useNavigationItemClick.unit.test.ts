import { useNavigationItemClick } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationItemClick";
import { renderHook } from "@testing-library/react";

const mockHandleItemClick = jest.fn();

jest.mock("@core-ui/hooks/useHandleItemClick", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => mockHandleItemClick,
}));

jest.mock("@ui-kit/Dropdown", () => ({ isInDropdown: () => false }));

const rowClick = () => ({
	target: document.createElement("div"),
	preventDefault: jest.fn(),
	stopPropagation: jest.fn(),
});

const chevronClick = () => {
	const chevron = document.createElement("button");
	chevron.setAttribute("data-collapsible-trigger", "");
	return { target: chevron, preventDefault: jest.fn(), stopPropagation: jest.fn() };
};

const clickHandler = (isGroup: boolean, onSelect: () => void) =>
	renderHook(() => useNavigationItemClick({ itemPath: "guide/install", isSelected: false, isGroup, onSelect })).result
		.current;

describe("useNavigationItemClick", () => {
	beforeEach(() => mockHandleItemClick.mockClear());

	it("leaves the chevron of a group to the collapsible it belongs to", () => {
		const onSelect = jest.fn();
		const event = chevronClick();

		clickHandler(true, onSelect)(event as never);

		expect(onSelect).not.toHaveBeenCalled();
		expect(mockHandleItemClick).not.toHaveBeenCalled();
	});

	it("leaves the chevron of an article row alone the same way", () => {
		const onSelect = jest.fn();
		const event = chevronClick();

		clickHandler(false, onSelect)(event as never);

		expect(mockHandleItemClick).not.toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it("toggles a group when the row itself is clicked", () => {
		const onSelect = jest.fn();
		const event = rowClick();

		clickHandler(true, onSelect)(event as never);

		expect(onSelect).toHaveBeenCalledTimes(1);
		expect(mockHandleItemClick).not.toHaveBeenCalled();
		expect(event.preventDefault).toHaveBeenCalled();
	});

	it("opens an article when its row is clicked", () => {
		const onSelect = jest.fn();
		const event = rowClick();

		clickHandler(false, onSelect)(event as never);

		expect(mockHandleItemClick).toHaveBeenCalledTimes(1);
	});
});
