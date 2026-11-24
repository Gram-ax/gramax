import { useNavigationItemClick } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationItemClick";
import { navigationTreeStore } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { renderHook } from "@testing-library/react";
import { link, resetNavigationTreeStore, seedTree } from "./tests/navigationTreeStoreTestUtils";

const mockHandleItemClick = jest.fn();

jest.mock("@core-ui/hooks/useHandleItemClick", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => mockHandleItemClick,
}));

jest.mock("@ui-kit/Dropdown", () => ({ isInDropdown: () => false }));

const mockIsMac = { value: true };

jest.mock("@core-ui/ContextServices/IsMac", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockIsMac.value;
		},
	},
}));

const rowClick = (modifiers: Partial<Record<"metaKey" | "ctrlKey" | "shiftKey", boolean>> = {}) => ({
	target: document.createElement("div"),
	preventDefault: jest.fn(),
	stopPropagation: jest.fn(),
	...modifiers,
});

const chevronClick = () => {
	const chevron = document.createElement("button");
	chevron.setAttribute("data-collapsible-trigger", "");
	return { target: chevron, preventDefault: jest.fn(), stopPropagation: jest.fn() };
};

const handlers = (isGroup: boolean, onSelect: () => void) =>
	renderHook(() =>
		useNavigationItemClick({
			id: "guide/install",
			itemPath: "guide/install",
			isSelected: false,
			isGroup,
			onSelect,
		}),
	).result.current;

const clickHandler = (isGroup: boolean, onSelect: () => void) => handlers(isGroup, onSelect).onClick;
const captureHandler = (isGroup: boolean, onSelect: () => void) => handlers(isGroup, onSelect).onClickCapture;

describe("useNavigationItemClick", () => {
	beforeEach(() => {
		mockHandleItemClick.mockClear();
		resetNavigationTreeStore();
		seedTree([link("guide/install"), link("guide/usage"), link("guide/faq")]);
		navigationTreeStore.getState().setMultiSelectEnabled(true);
	});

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

	it("takes a Cmd click in the capture phase and toggles the row into the selection", () => {
		const onSelect = jest.fn();
		const event = rowClick({ metaKey: true });

		captureHandler(false, onSelect)(event as never);

		expect(navigationTreeStore.getState().multiSelectedIds.has("guide/install")).toBe(true);
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
		expect(mockHandleItemClick).not.toHaveBeenCalled();
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("takes a Cmd click on a group without opening it", () => {
		const onSelect = jest.fn();

		captureHandler(true, onSelect)(rowClick({ metaKey: true }) as never);

		expect(onSelect).not.toHaveBeenCalled();
		expect(navigationTreeStore.getState().multiSelectedIds.has("guide/install")).toBe(true);
	});

	it("extends the selection to the row on a Shift click in the capture phase", () => {
		navigationTreeStore.getState().toggleMultiSelected("guide/usage");
		const event = rowClick({ shiftKey: true });

		captureHandler(false, jest.fn())(event as never);

		expect([...navigationTreeStore.getState().multiSelectedIds].sort()).toEqual(["guide/install", "guide/usage"]);
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it.each([
		["a plain click", {}],
		["a Ctrl click on macOS", { ctrlKey: true }],
	])("leaves %s to the bubble phase", (_name, modifiers) => {
		navigationTreeStore.getState().toggleMultiSelected("guide/usage");
		const event = rowClick(modifiers);

		captureHandler(false, jest.fn())(event as never);

		expect(event.preventDefault).not.toHaveBeenCalled();
		expect(event.stopPropagation).not.toHaveBeenCalled();
		expect(navigationTreeStore.getState().multiSelectedIds.has("guide/install")).toBe(false);
	});

	it("leaves a Cmd click on the chevron to the collapsible", () => {
		const event = { ...chevronClick(), metaKey: true };

		captureHandler(true, jest.fn())(event as never);

		expect(event.preventDefault).not.toHaveBeenCalled();
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	it("leaves a Cmd click alone in the capture phase while multi-select is disabled", () => {
		navigationTreeStore.getState().setMultiSelectEnabled(false);
		const event = rowClick({ metaKey: true });

		captureHandler(false, jest.fn())(event as never);

		expect(event.preventDefault).not.toHaveBeenCalled();
		expect(event.stopPropagation).not.toHaveBeenCalled();
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	it("clears the selection before opening the row on an ordinary click", () => {
		navigationTreeStore.getState().toggleMultiSelected("guide/usage");
		const clearedBeforeOpen = jest.fn();
		mockHandleItemClick.mockImplementationOnce(() =>
			clearedBeforeOpen(navigationTreeStore.getState().multiSelectedIds.size),
		);

		clickHandler(false, jest.fn())(rowClick() as never);

		expect(clearedBeforeOpen).toHaveBeenCalledWith(0);
	});

	it("treats Ctrl click on macOS as an ordinary click", () => {
		navigationTreeStore.getState().toggleMultiSelected("guide/usage");

		clickHandler(false, jest.fn())(rowClick({ ctrlKey: true }) as never);

		expect(mockHandleItemClick).toHaveBeenCalledTimes(1);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	it("opens the row on Cmd click while multi-select is disabled", () => {
		navigationTreeStore.getState().setMultiSelectEnabled(false);

		clickHandler(false, jest.fn())(rowClick({ metaKey: true }) as never);

		expect(mockHandleItemClick).toHaveBeenCalledTimes(1);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	it("leaves the selection empty on Cmd click of the open article", () => {
		navigationTreeStore.setState({ selectedId: "guide/install" });

		captureHandler(false, jest.fn())(rowClick({ metaKey: true }) as never);

		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
		expect(mockHandleItemClick).not.toHaveBeenCalled();
	});
});

describe("useNavigationItemClick off macOS", () => {
	beforeEach(() => {
		mockIsMac.value = false;
		mockHandleItemClick.mockClear();
		resetNavigationTreeStore();
		seedTree([link("guide/install"), link("guide/usage"), link("guide/faq")]);
		navigationTreeStore.getState().setMultiSelectEnabled(true);
	});

	afterEach(() => {
		mockIsMac.value = true;
	});

	it("takes a Ctrl click in the capture phase and toggles the row into the selection", () => {
		const event = rowClick({ ctrlKey: true });

		captureHandler(false, jest.fn())(event as never);

		expect(navigationTreeStore.getState().multiSelectedIds.has("guide/install")).toBe(true);
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it("treats a Meta click as an ordinary click", () => {
		navigationTreeStore.getState().toggleMultiSelected("guide/usage");
		const event = rowClick({ metaKey: true });

		captureHandler(false, jest.fn())(event as never);
		clickHandler(false, jest.fn())(event as never);

		expect(event.stopPropagation).not.toHaveBeenCalled();
		expect(mockHandleItemClick).toHaveBeenCalledTimes(1);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});
});
